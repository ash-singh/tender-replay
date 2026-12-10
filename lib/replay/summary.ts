// Imported by the /review client page: depend on schemas only, nothing that touches node:fs.
import { isCannotCheck, NOT_CHECKED, type CauseGroup, type Finding, type Requirement } from "./schemas";

export type Summary = { exclusion: Finding[]; points: Finding[]; unverifiable: Finding[]; notChecked: Finding[]; met: Finding[] };

const PROBLEM_ORDER: Finding["status"][] = ["non_compliant", "missing", "partial"];

const SEVERITY: Finding["status"][] = ["non_compliant", "missing", "partial", "unverifiable", "met"];
/** The finding whose status is most severe: the badge of a row that folds several findings with one cause. */
export const mostSevere = (findings: Finding[]): Finding =>
  findings.reduce((a, b) => (SEVERITY.indexOf(b.status) < SEVERITY.indexOf(a.status) ? b : a));

/** Group a bid check for the bidder: problems that could exclude them, problems that only cost points,
 *  requirements whose evidence is on a page that could not be read, requirements the checker skipped or that
 *  cannot be checked from the bid, and what is met. An unknown requirement counts as exclusion. */
export function summarise(requirements: Requirement[], findings: Finding[]): Summary {
  const consequence = new Map(requirements.map((q) => [q.id, q.consequence]));
  const s: Summary = { exclusion: [], points: [], unverifiable: [], notChecked: [], met: [] };
  for (const f of findings) {
    if (f.reason === NOT_CHECKED || isCannotCheck(f)) s.notChecked.push(f);
    else if (f.status === "met") s.met.push(f);
    else if (f.status === "unverifiable") s.unverifiable.push(f);
    else if (consequence.get(f.reqId) === "score_loss") s.points.push(f);
    else s.exclusion.push(f);
  }
  const byStatus = (a: Finding, b: Finding) => PROBLEM_ORDER.indexOf(a.status) - PROBLEM_ORDER.indexOf(b.status);
  s.exclusion.sort(byStatus);
  s.points.sort(byStatus);
  return s;
}

/** Distinct problems: findings that share a root cause count once. */
export function countCauses(findings: Finding[], groups: CauseGroup[]): number {
  const groupOf = new Map(groups.flatMap((g, i) => g.reqIds.map((id) => [id, i] as const)));
  const seen = new Set<string>();
  for (const f of findings) seen.add(groupOf.has(f.reqId) ? `g${groupOf.get(f.reqId)}` : f.reqId);
  return seen.size;
}

/** With root-cause groups, the headline counts problems to fix; the requirement counts follow. */
export function headline(s: Summary, groups: CauseGroup[] = []): string {
  const n = s.exclusion.length, m = s.points.length, u = s.unverifiable.length;
  if (n === 0 && m === 0) return u ? `No problems found in your bid · ${u} could not be verified` : "No problems found in your bid";
  const counts = `${n} could exclude you · ${m} cost points`;
  const tail = u ? ` · ${u} could not be verified` : "";
  if (!groups.length) return counts + tail;
  const causes = countCauses([...s.exclusion, ...s.points], groups);
  return `${causes} problem${causes === 1 ? "" : "s"} to fix, affecting ${n + m} requirements (${counts})${tail}`;
}