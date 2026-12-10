import { z } from "zod";

export const Page = z.object({ n: z.number().int(), text: z.string() });
export type Page = z.infer<typeof Page>;

export const Category = z.enum(["eligibility", "document", "format", "technical", "commercial", "deadline"]);

/** What the tender says happens if the bid fails this requirement: thrown out, or marked down. */
export const Consequence = z.enum(["exclusion", "score_loss"]);
export type Consequence = z.infer<typeof Consequence>;

export const Requirement = z.object({
  id: z.string(), // "R-001"
  text: z.string(),
  category: Category,
  consequence: Consequence,
  sourcePage: z.number().int(),
  evidenceNeeded: z.string(),
});
export type Requirement = z.infer<typeof Requirement>;

/** Stored results from before `consequence` have `mandatory` instead. Read them without a paid re-run;
 *  anything unclear counts as exclusion, never silently as points. */
export function normaliseRequirement(raw: unknown): Requirement {
  const r = raw as { consequence?: unknown; mandatory?: unknown };
  const consequence = r.consequence ?? (r.mandatory === false ? "score_loss" : "exclusion");
  return Requirement.parse({ ...(raw as object), consequence });
}

/** unverifiable: the evidence is on a page that could not be read (illegible scan, OCR skipped or failed).
 *  Not a claim that the bid is wrong, so it is never counted as a flag. */
export const Status = z.enum(["met", "partial", "missing", "non_compliant", "unverifiable"]);
// Field order matters: structured output is generated in this order, so evidence and reasoning come before the verdict.
export const Finding = z.object({
  reqId: z.string(),
  bidPage: z.number().int().nullable(),
  bidEvidence: z.string(), // quote or ""
  reason: z.string(),
  status: Status,
});
export type Finding = z.infer<typeof Finding>;

/** Problem findings the bidder fixes together, as one issue. Shown on /review only; scoring stays per requirement. */
export const ProblemGroup = z.object({ title: z.string(), reqIds: z.array(z.string()) });
export type ProblemGroup = z.infer<typeof ProblemGroup>;

/** Reason given when the model returned no finding for a requirement: unknown, not a defect in the bid. */
export const NOT_CHECKED = "Not checked: the checker returned no result for this requirement";

/** Prefix for an "unverifiable" finding when no bid page was unreadable: it cannot be told from the bid at all
 *  (an evaluation outcome, the submission channel), which is not an illegible scan. */
export const CANNOT_CHECK = "Cannot be checked from the bid";
export const isCannotCheck = (f: { status: string; reason: string }) =>
  f.status === "unverifiable" && f.reason.startsWith(CANNOT_CHECK);

export const Issue = z.object({
  id: z.string(), // "K-01"
  description: z.string(),
  tenderPage: z.number().int(),
  severity: z.enum(["exclusion", "score_loss"]),
});
export type Issue = z.infer<typeof Issue>;

export const AnswerKey = z.object({ caseId: z.string(), issues: z.array(Issue) });
export type AnswerKey = z.infer<typeof AnswerKey>;

export const HumanReview = z.object({
  reviewer: z.string(),
  minutes: z.number(),
  caughtIssueIds: z.array(z.string()),
});
export type HumanReview = z.infer<typeof HumanReview>;

/** No human baseline yet: either no review, or the stand-in file whose reviewer starts with "placeholder". */
export const isPlaceholderReview = (hr: HumanReview | null): boolean =>
  !hr || hr.reviewer.trim().toLowerCase().startsWith("placeholder");

export const Match = z.object({ issueId: z.string(), reqId: z.string() });
export type Match = z.infer<typeof Match>;

export type Scorecard = {
  tp: number; fp: number; fn: number;
  precision: number; recall: number; f1: number;
  caught: Match[]; missed: string[]; falseAlarms: string[];
  humanMissedAiCaught: string[]; humanRecall: number | null;
  manualHours: number; aiMinutes: number;
};

export type CaseMeta = { id: string; title: string; buyer: string; sourceUrl: string; outcome: string };

export type RunResult = {
  caseId: string; meta: CaseMeta; ranAt: string;
  tenderPages: number; bidPages: number;
  requirements: Requirement[]; findings: Finding[];
  answerKey: AnswerKey; humanReview: HumanReview | null; scorecard: Scorecard;
};
