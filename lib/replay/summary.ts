// Imported by the /review client page: depend on schemas only, nothing that touches node:fs.
import { isCannotCheck, NOT_CHECKED, type Finding, type ProblemGroup, type Requirement } from "./schemas";

/** A finding the bidder has to act on: not met, actually checked, and not "cannot verify" (an unreadable page or
 *  something the bid cannot show is not a defect the bidder can fix). */
export const isProblem = (f: Finding) => f.status !== "met" && f.status !== "unverifiable" && f.reason !== NOT_CHECKED;

/** Make grouping safe: every problem id in exactly one group. Unknown ids are dropped, an id in two groups stays
 *  in the first, empty groups are dropped, and a problem left out becomes its own group. */
export function fixGroups(problemIds: string[], raw: ProblemGroup[], titleFor: (id: string) => string): ProblemGroup[] {
  const left = new Set(problemIds);
  const out: ProblemGroup[] = [];
  for (const g of raw) {
    const reqIds = [...new Set(g.reqIds)].filter((id) => left.has(id));
    reqIds.forEach((id) => left.delete(id));
    if (reqIds.length) out.push({ title: g.title.trim() || titleFor(reqIds[0]), reqIds });
  }
  for (const id of problemIds) if (left.has(id)) out.push({ title: titleFor(id), reqIds: [id] });
  return out;
}

/** One issue the bidder has to fix: one or more problem findings. */
export type IssueGroup = { title: string; findings: Finding[] };
/** unverifiable: the evidence is on a bid page that could not be read. notChecked also holds requirements that
 *  cannot be checked from the bid at all. */
export type Summary = { exclusion: IssueGroup[]; points: IssueGroup[]; unverifiable: Finding[]; notChecked: Finding[]; met: Finding[] };

const PROBLEM_ORDER: Finding["status"][] = ["non_compliant", "missing", "partial"];
const rank = (f: Finding) => PROBLEM_ORDER.indexOf(f.status);

/** Sort a bid check for the bidder: issues that could exclude them, issues that only cost points, requirements the
 *  checker skipped or that cannot be checked from the bid, requirements on unreadable pages, and what is met.
 *  Problems are grouped into issues (`groups` from /api/review; without them,
 *  one per problem). A group is exclusion if any member is; an unknown requirement counts as exclusion. */
export function summarise(requirements: Requirement[], findings: Finding[], groups?: ProblemGroup[] | null): Summary {
  const req = new Map(requirements.map((q) => [q.id, q]));
  const s: Summary = { exclusion: [], points: [], unverifiable: [], notChecked: [], met: [] };
  const problems = new Map<string, Finding>();
  for (const f of findings) {
    if (f.reason === NOT_CHECKED || isCannotCheck(f)) s.notChecked.push(f);
    else if (f.status === "met") s.met.push(f);
    else if (f.status === "unverifiable") s.unverifiable.push(f);
    else problems.set(f.reqId, f);
  }
  const fixed = fixGroups([...problems.keys()], groups ?? [], (id) => req.get(id)?.text ?? id);
  const byRank = (a: Finding, b: Finding) => rank(a) - rank(b);
  const issues = fixed.map((g) => ({ title: g.title, findings: g.reqIds.map((id) => problems.get(id)!).sort(byRank) }));
  issues.sort((a, b) => rank(a.findings[0]) - rank(b.findings[0]));
  for (const g of issues) {
    const points = g.findings.every((f) => req.get(f.reqId)?.consequence === "score_loss");
    (points ? s.points : s.exclusion).push(g);
  }
  return s;
}

export function headline(s: Summary): string {
  const n = s.exclusion.length, m = s.points.length, u = s.unverifiable.length;
  const tail = u ? ` · ${u} could not be verified` : "";
  return (n === 0 && m === 0 ? "No problems found in your bid" : `${n} could exclude you · ${m} could cost you points`) + tail;
}

export type Verdict = { tone: "red" | "amber" | "green"; title: string; caution: boolean; readiness: number | null };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Can the bidder submit? Computed in code from the summary, never by the AI. Bid readiness =
 *  round(100 × (met + 0.5 × partial) / checked), capped at 49 while any issue could exclude the bid. */
export function verdict(s: Summary): Verdict {
  const problems = [...s.exclusion, ...s.points].flatMap((g) => g.findings);
  const checked = s.met.length + problems.length;
  const partial = problems.filter((f) => f.status === "partial").length;
  let readiness = checked ? Math.round((100 * (s.met.length + 0.5 * partial)) / checked) : null;
  if (readiness !== null && s.exclusion.length) readiness = Math.min(readiness, 49);
  const n = s.exclusion.length, m = s.points.length, k = s.notChecked.length, u = s.unverifiable.length;
  if (n) return { tone: "red", title: `Not ready: fix ${plural(n, "issue", "issues")} that could exclude you`, caution: true, readiness };
  if (m) return { tone: "amber", title: `Ready to submit, but you could win more points (${plural(m, "fix", "fixes")})`, caution: true, readiness };
  if (u) return { tone: "amber", title: `Nearly ready: ${plural(u, "requirement", "requirements")} could not be verified (unreadable page)`, caution: true, readiness };
  if (k) return { tone: "amber", title: `Nearly ready: ${plural(k, "requirement", "requirements")} not checked`, caution: true, readiness };
  return { tone: "green", title: "Ready to submit", caution: false, readiness };
}
