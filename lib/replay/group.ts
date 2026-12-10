import { z } from "zod";
import { callClaude, FAST_MODEL, type CallJson } from "./llm";
import { ProblemGroup, type Finding, type Requirement } from "./schemas";
import { fixGroups, isProblem } from "./summary";

export { fixGroups };

const SYSTEM = `Group these bid problems by the single issue a bidder would fix. Put findings together only when one fix resolves both or one causes the other (for example, turnover below the minimum and the missing parent company guarantee that the tender asks for in that case). Otherwise keep them apart.
Title: under 10 words, plain English, for the bidder, no field names. Use every reqId given exactly once.`;

const Out = z.object({ groups: z.array(ProblemGroup) });

/** /review only, after the bid check: one fast call that groups problem findings into issues the bidder fixes.
 *  Uncached (user uploads are never stored). Never throws: on any failure, one group per problem. */
export async function groupProblems(requirements: Requirement[], findings: Finding[], llm: CallJson = callClaude): Promise<ProblemGroup[]> {
  const req = new Map(requirements.map((q) => [q.id, q]));
  const problems = findings.filter(isProblem);
  const ids = problems.map((f) => f.reqId);
  const titleFor = (id: string) => req.get(id)?.text ?? id;
  if (problems.length < 2) return fixGroups(ids, [], titleFor);
  const user = "Problems:\n" + problems.map((f) => {
    const q = req.get(f.reqId);
    return `- ${f.reqId} (tender p.${q?.sourcePage ?? "?"}, ${f.status}): ${q?.text ?? ""}\n  Why: ${f.reason}`;
  }).join("\n");
  try {
    const { groups } = await llm({ model: FAST_MODEL, system: SYSTEM, user, schema: Out, maxTokens: 4000 });
    return fixGroups(ids, groups, titleFor);
  } catch (e) {
    console.error("grouping failed; showing one group per problem", e);
    return fixGroups(ids, [], titleFor);
  }
}
