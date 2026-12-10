import { z } from "zod";
import { FAST_MODEL, type CallJson } from "./llm";
import { CauseGroup, type Finding, type Requirement } from "./schemas";
import { isFlag } from "./score";

const SYSTEM = `You group the problems a tender compliance check found in a bid. Several requirements often fail for the same underlying reason: one missing document, one wrong signatory, one unreadable scanned page. Return a group for each such shared cause, naming the cause in one short plain sentence a bidder can act on (fix this once and these requirements are met), and listing the requirement ids it explains.
Group only findings that clearly come from the same defect in the bid, not merely the same topic. Each requirement id goes in at most one group. Leave out findings with a cause of their own. A group needs at least two ids.`;

const Out = z.object({ groups: z.array(CauseGroup) });

/** One extra call: groups flagged (and unverifiable) findings that share a root cause. Findings are left as they are. */
export async function groupByCause(findings: Finding[], reqs: Requirement[], llm: CallJson): Promise<CauseGroup[]> {
  const text = new Map(reqs.map((r) => [r.id, r.text]));
  const problems = findings.filter((f) => isFlag(f) || f.status === "unverifiable");
  if (problems.length < 2) return [];
  const out = await llm({
    model: FAST_MODEL,
    system: SYSTEM,
    user: `Flagged findings:\n${JSON.stringify(problems.map((f) => ({
      reqId: f.reqId, requirement: text.get(f.reqId), status: f.status, reason: f.reason, bidPage: f.bidPage,
    })), null, 1)}`,
    schema: Out,
    maxTokens: 8000,
  });
  // Keep only known ids, each in one group, groups of two or more.
  const known = new Set(problems.map((f) => f.reqId)), used = new Set<string>();
  const groups: CauseGroup[] = [];
  for (const g of out.groups) {
    const reqIds = [...new Set(g.reqIds)].filter((id) => known.has(id) && !used.has(id));
    if (reqIds.length < 2) continue; // a dropped group must not use up ids a later group needs
    reqIds.forEach((id) => used.add(id));
    groups.push({ cause: g.cause, reqIds });
  }
  return groups;
}
