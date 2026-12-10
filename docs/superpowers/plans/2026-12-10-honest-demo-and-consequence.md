# Honest Demo Page + Consequence Rating Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop showing claims that aren't real (placeholder human baseline, broken Re-run button), and tell bidders which problems would exclude them and which only cost points.

**Architecture:** A `consequence` field on `Requirement` comes from extraction; old stored results are normalised on load. `/review` splits and counts problems by consequence. Demo and home pages hide the placeholder human review and the replay button when replay is off.

**Tech Stack:** Next.js 15, zod, vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-honest-demo-and-consequence-design.md`

## Global Constraints

- Tests run with no API key and no network (`fakeLlm()` in `tests/helpers.ts`). No paid run without asking the user.
- Don't change answer-key matching or `computeScore` maths. Replay numbers must be unchanged for the stored demo result.
- Copy (exact): section headings "Could get your bid thrown out" and "Will cost you points"; headline `${n} could exclude you · ${m} cost points`; when both are 0, "No problems found in your bid".
- No consequence stated in the tender → `exclusion`.
- Feature branch off `main` (204eae4); commit per task; `npx vitest run` and `npm run lint` before each commit.

## Review Focus

1. Stored `results/demo-grounds-maintenance.json` (has `mandatory`, no `consequence`) still renders `/case/demo-grounds-maintenance` with the same recall/precision (Task 2 test).
2. Human review JSON with reviewer "Placeholder — …" (capital P) is treated as a placeholder (Task 1 test).
3. A finding with reason `NOT_CHECKED` is not counted in either headline number (Task 3 test).
4. A requirement whose finding is "met" never appears under either problem heading (Task 3 test).
5. Model returns a requirement without `consequence` in a cached/old reply: the schema rejects it, so no silent "points". Covered by lenient loading only for stored results, not for live extraction (Task 2).

---

### Task 1: Hide placeholder human baseline and the dead Re-run button

**Files:**
- Modify: `lib/replay/schemas.ts` (add helper), `lib/replay/pipeline.ts:56-57`, `lib/replay/run.ts`, `app/case/[id]/page.tsx`, `app/page.tsx`
- Test: `tests/honest-demo.test.ts`

**Interfaces:**
- Produces: `isPlaceholderReview(hr: HumanReview | null): boolean` in `lib/replay/schemas.ts` (true when null, or reviewer trimmed and lowercased starts with "placeholder").
- Produces: `replayEnabled(production = process.env.NODE_ENV === "production"): boolean` in `lib/replay/run.ts`; `handleRun` uses it.

- [ ] **Step 1: Failing tests:** `isPlaceholderReview(null) === true`; reviewer "placeholder — replace…" → true; "Placeholder x" → true; "Jo, bid manager" → false. `replayEnabled(true) === false`, `replayEnabled(false) === true`. Pipeline: running the mini case with a placeholder `human_review.json` gives `scorecard.humanRecall === null` and `humanMissedAiCaught` `[]` (use the existing offline pipeline test pattern with a temp human_review.json, or a `computeScore` call with `human: null` via the pipeline's new guard).
- [ ] **Step 2:** `npx vitest run tests/honest-demo.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Pipeline passes `human: isPlaceholderReview(hr) ? null : hr`. Case page: when `isPlaceholderReview(r.humanReview)`, don't render the "Human recall" Stat or the "Humans missed it" section (grid stays tidy with 3 stats). This also covers the already-stored result, whose `humanRecall` is 0.5. Home page: render `RunButton` only if `replayEnabled()`.
- [ ] **Step 4:** `npx vitest run` + `npm run lint` → PASS. `npm run dev`: `/case/demo-grounds-maintenance` shows no human card. With `NODE_ENV=production npm run build && npm start`, no Re-run button appears on `/`.
- [ ] **Step 5: Commit** `fix: hide placeholder human baseline and replay button when off`.

### Task 2: `consequence` on requirements (extraction + lenient loading + checker wording)

**Files:**
- Modify: `lib/replay/schemas.ts`, `lib/replay/extract.ts` (SYSTEM), `lib/replay/check.ts` (SYSTEM line 14), `lib/replay/cases.ts` (`loadResult`), `tests/helpers.ts` (fake replies), `app/case/[id]/page.tsx:94`
- Test: `tests/consequence.test.ts`, existing `tests/schemas.test.ts`

**Interfaces:**
- Produces: `Consequence = z.enum(["exclusion", "score_loss"])`; `Requirement` has `consequence: Consequence` and no `mandatory`.
- Produces: `normaliseRequirement(raw: unknown): Requirement` in `lib/replay/schemas.ts`: `consequence ?? (mandatory === false ? "score_loss" : "exclusion")`, drops `mandatory`. `loadResult` maps `requirements` through it.

- [ ] **Step 1: Failing tests:**
  - `Requirement.parse({...,consequence:"exclusion"})` ok; missing consequence → throws.
  - `normaliseRequirement({...,mandatory:true})` → `consequence:"exclusion"`; `mandatory:false` → `"score_loss"`; neither → `"exclusion"`; has `consequence:"score_loss"` → kept.
  - `loadResult("demo-grounds-maintenance")` → every requirement has a consequence, and `scorecard` equals the file's stored scorecard (recall/precision unchanged).
  - Prompt tests (string checks, no model): extract SYSTEM contains "If the tender states no consequence, use exclusion"; check SYSTEM does not contain "mandatory field" and contains "never mention field names".
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement.** Extract prompt addition: "consequence: exclusion for pass/fail rules, eligibility, mandatory documents and anything the tender says will lead to exclusion, rejection or disqualification; score_loss for scored or evaluated answers. If the tender states no consequence, use exclusion." Check prompt: replace the "The mandatory field…" sentence with "Write reasons for the bidder in plain words; never mention field names, flags or the requirement schema." Update `tests/helpers.ts` fakes to `consequence: "exclusion"`. Case page line 94 shows `· could exclude` / `· points` instead of `· mandatory`.
- [ ] **Step 4:** `npx vitest run` + `npm run lint` + `npx tsc --noEmit` → PASS.
- [ ] **Step 5: Commit** `feat: rate each requirement as exclusion or points`.

### Task 3: `/review` results split by consequence

**Files:**
- Create: `lib/replay/summary.ts`
- Modify: `app/review/page.tsx` (Findings component, requirements table line ~110)
- Test: `tests/summary.test.ts`

**Interfaces:**
- Consumes: `Requirement.consequence` (Task 2), `NOT_CHECKED`.
- Produces: `summarise(requirements: Requirement[], findings: Finding[]): { exclusion: Finding[]; points: Finding[]; notChecked: Finding[]; met: Finding[] }`. A problem is status non_compliant/missing/partial with reason ≠ NOT_CHECKED. Within each list the order is non_compliant, missing, partial. An unknown reqId counts as exclusion.

- [ ] **Step 1: Failing tests:** mixed fixture (2 exclusion problems, 1 points problem, 1 NOT_CHECKED on an exclusion req, 2 met) → lengths 2/1/1/2; met never in exclusion/points; ordering within exclusion is non_compliant before partial.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement** `summarise`. In `Findings`, headline uses the exact copy. Render "Could get your bid thrown out" (red), then "Will cost you points" (amber), then "Not checked", then "Met". Skip empty sections. Requirements table: replace `· mandatory` with `· could exclude` / `· points`.
- [ ] **Step 4:** `npx vitest run` + `npm run lint` → PASS. `npm run dev` with no key: the page loads and the form renders (a full results check needs a paid run, so ask the user first).
- [ ] **Step 5: Commit** `feat: split review results into exclusion and points`.
