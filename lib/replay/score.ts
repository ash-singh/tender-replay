import { z } from "zod";
import { callJson, JUDGE_MODEL } from "./llm";
import { Match, type AnswerKey, type Finding, type HumanReview, type Requirement, type Scorecard } from "./schemas";

export const isFlag = (f: Finding) => f.status !== "met";

/** Opus judge: which flagged finding (if any) describes each known issue. Never seen by extract/check. */
export async function matchIssues(findings: Finding[], reqs: Requirement[], key: AnswerKey): Promise<Match[]> {
  const flags = findings.filter(isFlag).map((f) => ({ ...f, requirement: reqs.find((r) => r.id === f.reqId)?.text }));
  if (!flags.length || !key.issues.length) return [];
  const out = await callJson({
    model: JUDGE_MODEL,
    system: `You grade an AI tender reviewer against an answer key. For each known issue, pick the single flagged finding (by reqId) that identifies the same defect in the bid, or omit the issue if no flag identifies it. A flag counts only if it points at the same underlying problem, not merely the same topic. Each reqId may be used for at most one issue.`,
    user: `<known_issues>\n${JSON.stringify(key.issues, null, 1)}\n</known_issues>\n<flags>\n${JSON.stringify(flags, null, 1)}\n</flags>`,
    schema: z.object({ matches: z.array(Match) }),
  });
  return dedupe(out.matches, new Set(key.issues.map((i) => i.id)), new Set(flags.map((f) => f.reqId)));
}

function dedupe(ms: Match[], issueIds: Set<string>, reqIds: Set<string>): Match[] {
  const usedI = new Set<string>(), usedR = new Set<string>();
  return ms.filter((m) => {
    if (!issueIds.has(m.issueId) || !reqIds.has(m.reqId) || usedI.has(m.issueId) || usedR.has(m.reqId)) return false;
    usedI.add(m.issueId); usedR.add(m.reqId);
    return true;
  });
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
  const tp = caughtIds.size;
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
