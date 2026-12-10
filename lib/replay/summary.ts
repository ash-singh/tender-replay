// Imported by the /review client page: depend on schemas only, nothing that touches node:fs.
import { NOT_CHECKED, type Finding, type ProblemGroup, type Requirement } from "./schemas";

/** A finding the bidder has to act on: not met, and actually checked. */
export const isProblem = (f: Finding) => f.status !== "met" && f.reason !== NOT_CHECKED;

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

export type Summary = { exclusion: Finding[]; points: Finding[]; notChecked: Finding[]; met: Finding[] };

const PROBLEM_ORDER: Finding["status"][] = ["non_compliant", "missing", "partial"];

/** Group a bid check for the bidder: problems that could exclude them, problems that only cost points,
 *  requirements the checker skipped, and what is met. An unknown requirement counts as exclusion. */
export function summarise(requirements: Requirement[], findings: Finding[]): Summary {
  const consequence = new Map(requirements.map((q) => [q.id, q.consequence]));
  const s: Summary = { exclusion: [], points: [], notChecked: [], met: [] };
  for (const f of findings) {
    if (f.reason === NOT_CHECKED) s.notChecked.push(f);
    else if (f.status === "met") s.met.push(f);
    else if (consequence.get(f.reqId) === "score_loss") s.points.push(f);
    else s.exclusion.push(f);
  }
  const byStatus = (a: Finding, b: Finding) => PROBLEM_ORDER.indexOf(a.status) - PROBLEM_ORDER.indexOf(b.status);
  s.exclusion.sort(byStatus);
  s.points.sort(byStatus);
  return s;
}

export function headline(s: Summary): string {
  const n = s.exclusion.length, m = s.points.length;
  return n === 0 && m === 0 ? "No problems found in your bid" : `${n} could exclude you · ${m} cost points`;
}
