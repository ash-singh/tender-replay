import { z } from "zod";
import { callJson, JUDGE_MODEL, type CallJson } from "./llm";
import { Match, NOT_CHECKED, type AnswerKey, type Finding, type HumanReview, type Requirement, type Scorecard } from "./schemas";

/** A flag is a real claim that the bid falls short; a requirement the checker skipped, or could not verify
 *  because the page was unreadable, is not one. */
export const isFlag = (f: Finding) => f.status !== "met" && f.status !== "unverifiable" && f.reason !== NOT_CHECKED;

/** Opus judge: which flagged finding (if any) describes each known issue. Never seen by extract/check. */
export async function matchIssues(findings: Finding[], reqs: Requirement[], key: AnswerKey, llm: CallJson = callJson): Promise<Match[]> {
  const flags = findings.filter(isFlag).map((f) => ({ ...f, requirement: reqs.find((r) => r.id === f.reqId)?.text }));
  if (!flags.length || !key.issues.length) return [];
  const out = await llm({
    model: JUDGE_MODEL,
    system: `You grade an AI tender reviewer against an answer key. For each flagged finding, return the id of the known issue it identifies, or omit the flag if it matches none. A flag counts only if it points at the same underlying defect in the bid, not merely the same topic. Several flags may map to the same issue; each flag maps to at most one issue.`,
    user: `<known_issues>\n${JSON.stringify(key.issues, null, 1)}\n</known_issues>\n<flags>\n${JSON.stringify(flags, null, 1)}\n</flags>`,
    schema: z.object({ matches: z.array(Match) }),
  });
  const issueIds = new Set(key.issues.map((i) => i.id)), reqIds = new Set(flags.map((f) => f.reqId));
  const usedR = new Set<string>();
  // many flags -> one issue allowed; each flag at most once
  return out.matches.filter((m) => issueIds.has(m.issueId) && reqIds.has(m.reqId) && !usedR.has(m.reqId) && usedR.add(m.reqId));
}

const ratio = (a: number, b: number) => (b === 0 ? 0 : a / b);
export const MINUTES_PER_PAGE = 3;

/** Pure scoring math (unit-tested). */
export function computeScore(args: {
  findings: Finding[]; key: AnswerKey; matches: Match[]; human: HumanReview | null;
  pages: number; aiMinutes: number;
}): Scorecard {
  const { findings, key, matches, human } = args;
  const flags = findings.filter(isFlag).map((f) => f.reqId);
  const matchedReqs = new Set(matches.map((m) => m.reqId));
  const caughtIds = new Set(matches.map((m) => m.issueId));
  const tp = caughtIds.size; // issues with >=1 matching flag
  const fn = key.issues.length - tp;
  const falseAlarms = flags.filter((r) => !matchedReqs.has(r));
  const fp = falseAlarms.length;
  const precision = ratio(tp, tp + fp), recall = ratio(tp, tp + fn);
  const humanCaught = new Set(human?.caughtIssueIds ?? []);
  return {
    tp, fp, fn, precision, recall,
    f1: ratio(2 * precision * recall, precision + recall),
    caught: matches,
    missed: key.issues.filter((i) => !caughtIds.has(i.id)).map((i) => i.id),
    falseAlarms,
    humanMissedAiCaught: human ? [...caughtIds].filter((id) => !humanCaught.has(id)) : [],
    humanRecall: human ? ratio(key.issues.filter((i) => humanCaught.has(i.id)).length, key.issues.length) : null,
    manualHours: (args.pages * MINUTES_PER_PAGE) / 60,
    aiMinutes: args.aiMinutes,
  };
}
