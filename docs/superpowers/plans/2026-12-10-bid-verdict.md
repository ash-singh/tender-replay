# Bid Verdict Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a verdict (can I submit?) with a small readiness number at the top of /review results, and align terminology.

**Architecture:** A pure `verdict(summary)` in `lib/replay/summary.ts` (browser-safe), computed from the existing `Summary`. The page renders it above the issue lists. Copy changes on the demo and home pages. No API, prompt or replay changes.

**Tech Stack:** Next.js 15, vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-bid-verdict-design.md`

## Global Constraints

- Exact verdict copy and formula as in the spec (singular/plural: "1 issue" / "2 issues", "1 fix" / "2 fixes", "1 requirement" / "2 requirements").
- Readiness capped at 49 with any exclusion issue; computed in code only.
- No changes to `app/api/*`, prompts, `lib/replay/pipeline.ts`, `score.ts` or `results/`.
- Tests with no key and no network; feature branch; commit per task; then ship (push, PR, merge, deploy, free live checks) per tender-dev's role. A paid check only with the user's OK.

## Review Focus

1. Every requirement partial and no exclusion issue → amber, readiness 50 (Task 1).
2. One exclusion issue but 27/28 met → readiness 49, red (Task 1).
3. All met, 2 not checked → amber "Nearly ready", never green (Task 1).
4. Tender-only upload (findings null) → no verdict block at all (Task 2).
5. All findings NOT_CHECKED → verdict amber, no number shown (Task 1).

---

### Task 1: `verdict()`

**Files:** Modify `lib/replay/summary.ts`; Test `tests/summary.test.ts`

**Interfaces:**
- Consumes: `Summary`, `IssueGroup` (existing).
- Produces: `type Verdict = { tone: "red" | "amber" | "green"; title: string; caution: boolean; readiness: number | null }` and `verdict(s: Summary): Verdict` in `lib/replay/summary.ts`. Partial count = findings with status "partial" across `s.exclusion`/`s.points` groups. Checked = met + all problem findings.

- [ ] **Step 1: Failing tests:** one exclusion issue (1 non_compliant) + 27 met → `{tone:"red", title:"Not ready: fix 1 issue that could exclude you", caution:true, readiness:49}`; 2 exclusion issues → "fix 2 issues"; only points issues (1 partial of 4, rest met) → amber "Ready to submit, but you could win more points (1 fix)", readiness 88; all met + 2 not checked → amber "Nearly ready: 2 requirements not checked", readiness 100; all met → green "Ready to submit", caution false, readiness 100; all not checked → readiness null; 4 partial points-only → readiness 50.
- [ ] **Step 2:** `npx vitest run tests/summary.test.ts` → FAIL.
- [ ] **Step 3:** implement `verdict`.
- [ ] **Step 4:** PASS. **Step 5: Commit** `feat: bid verdict and readiness number`.

### Task 2: Verdict on /review + terminology

**Files:** Modify `app/review/page.tsx`, `app/case/[id]/page.tsx:45`, `app/page.tsx:27` (and intro copy at :14 if it uses "score" for the AI's accuracy)

- [ ] **Step 1:** Render a verdict block at the top of the results (only when `review.findings` exists): title large, tone colour (red/amber/emerald, matching existing badge palette, dark mode included), "Bid readiness NN/100" small under it (omit when null), caution line "AI can miss things. Read the tender too." when `caution`. The existing headline stays below as the section summary. After results arrive, scroll the verdict into view.
- [ ] **Step 2:** Copy: demo page heading → "How accurate the AI was"; home link → "See how accurate the AI was →". UI copy uses "issue" for grouped problems.
- [ ] **Step 3:** `npx vitest run`, `npm run lint`, `npx tsc --noEmit`, `npm run build` → PASS. Check in the browser with a stubbed `/api/review` for red, amber and green.
- [ ] **Step 4: Commit** `feat: show verdict on review page; align terminology`, then ship and run the free live checks.
