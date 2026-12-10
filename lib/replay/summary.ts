// Imported by the /review client page: depend on schemas only, nothing that touches node:fs.
import { NOT_CHECKED, type Finding, type Requirement } from "./schemas";

export type Summary = { exclusion: Finding[]; points: Finding[]; unverifiable: Finding[]; notChecked: Finding[]; met: Finding[] };

const PROBLEM_ORDER: Finding["status"][] = ["non_compliant", "missing", "partial"];

/** Group a bid check for the bidder: problems that could exclude them, problems that only cost points,
 *  requirements whose evidence is on a page that could not be read, requirements the checker skipped,
 *  and what is met. An unknown requirement counts as exclusion. */
export function summarise(requirements: Requirement[], findings: Finding[]): Summary {
  const consequence = new Map(requirements.map((q) => [q.id, q.consequence]));
  const s: Summary = { exclusion: [], points: [], unverifiable: [], notChecked: [], met: [] };
  for (const f of findings) {
    if (f.reason === NOT_CHECKED) s.notChecked.push(f);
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

export function headline(s: Summary): string {
  const n = s.exclusion.length, m = s.points.length, u = s.unverifiable.length;
  const main = n === 0 && m === 0 ? "No problems found in your bid" : `${n} could exclude you · ${m} cost points`;
  return u ? `${main} · ${u} could not be verified` : main;
}
