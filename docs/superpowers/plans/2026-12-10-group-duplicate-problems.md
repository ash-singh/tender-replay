# Group Duplicate Problems Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** /review counts and shows problems as issues a bidder must fix, grouping duplicate findings.

**Architecture:** After `checkBid`, the /review path makes one fast-model call that groups problem findings. Code validates the groups, so every problem appears exactly once. `summarise` and `headline` work on groups. Replay/scoring is untouched.

**Tech Stack:** Next.js 15, zod, vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-group-duplicate-problems-design.md`

## Global Constraints

- Tests with no key and no network (`fakeLlm`). Every rejection still happens before any Claude call.
- `runCase`, `computeScore`, `results/*.json` unchanged; the replay demo numbers must not move.
- Grouping failure never fails the review: fall back to one group per problem.
- Grouping is skipped (no call) when there's no bid or fewer than 2 problems.
- Headline copy unchanged in form: `${n} could exclude you · ${m} cost points`, counting groups.
- Uncached `callClaude` for user uploads (store nothing).
- Feature branch, commit per task, then ship (push, PR, merge, deploy, free live checks) per tender-dev's standing role.

## Review Focus

1. Model returns a reqId that isn't a problem (a "met" one) → dropped, not shown as a problem (Task 1).
2. Model returns the same reqId in two groups → kept in the first only (Task 1).
3. Model leaves a problem out → it appears as its own group (Task 1).
4. Grouping call throws → review still 200 with one group per problem (Task 2).
5. Group mixing an exclusion and a points requirement → listed under exclusion, counted once (Task 3).

---

### Task 1: `groupProblems` with validation

**Files:** Create `lib/replay/group.ts`; Test `tests/group.test.ts`; Modify `tests/helpers.ts` (fake reply for prompts starting `Problems:`)

**Interfaces:**
- Produces: `type ProblemGroup = { title: string; reqIds: string[] }`, exported from `lib/replay/schemas.ts` (browser-safe).
- Produces: `groupProblems(requirements: Requirement[], findings: Finding[], llm: CallJson): Promise<ProblemGroup[]>` in `lib/replay/group.ts`. User prompt starts with `Problems:`. It lists each problem's reqId, requirement text, tender page, status and reason.
- Produces: `fixGroups(problemIds: string[], raw: ProblemGroup[], titleFor: (id: string) => string): ProblemGroup[]` (pure, exported for tests).

- [ ] **Step 1: Failing tests:** `fixGroups(["R-1","R-2","R-3"], [{title:"Turnover",reqIds:["R-1","R-3"]}], t)` → `[{Turnover,[R-1,R-3]},{t(R-2),[R-2]}]`; unknown/met id dropped; duplicate id kept in first; empty group dropped. `groupProblems` with fewer than 2 problems makes 0 llm calls and returns singletons. With fakeLlm grouping R-001+R-002 → one group; llm throws → singletons.
- [ ] **Step 2:** `npx vitest run tests/group.test.ts` → FAIL.
- [ ] **Step 3: Implement.** System prompt: "Group these bid problems by the single issue a bidder would fix. Put findings together only when one fix resolves both or one causes the other (for example, turnover below the minimum and the missing parent company guarantee that the tender asks for in that case). Otherwise keep them apart. Title: under 10 words, plain English, for the bidder, no field names. Use every reqId given exactly once." Problems = status ≠ met and reason ≠ NOT_CHECKED.
- [ ] **Step 4:** run → PASS. **Step 5: Commit** `feat: group duplicate bid problems`.

### Task 2: Wire into /review

**Files:** Modify `lib/replay/review.ts`; Test `tests/review.test.ts`

- [ ] **Step 1: Failing tests:** upload with bid → body has `groups` (array) and each problem reqId appears exactly once across groups; tender only → `groups: null` and no grouping call; grouping llm throws → 200 with singleton groups.
- [ ] **Step 2:** FAIL. **Step 3:** call `groupProblems` after `runBlind` in `handleReview` (not inside `runBlind`, so replay is untouched). **Step 4:** PASS. **Step 5: Commit** `feat: return problem groups from review`.

### Task 3: Results page counts and shows groups

**Files:** Modify `lib/replay/summary.ts`, `app/review/page.tsx`; Test `tests/summary.test.ts`

**Interfaces:** `summarise(requirements, findings, groups?: ProblemGroup[] | null)` → `exclusion` and `points` become `{ title: string; findings: Finding[] }[]`. With no groups, one group per problem, titled with the requirement text. A group goes under exclusion if any member is exclusion. Groups are ordered by their worst member status. `headline` counts groups.

- [ ] **Step 1: Failing tests:** 3 exclusion problems with groups [[R-1,R-2],[R-3]] → `exclusion.length === 2`, headline "2 could exclude you · 0 cost points"; mixed exclusion+points group → under exclusion only; no groups → same counts as today.
- [ ] **Step 2:** FAIL. **Step 3:** implement. Page: under each heading, the group title in bold, then its member rows (status badge, requirement, why). A single-member group shows its row only, without repeating the title.
- [ ] **Step 4:** `npx vitest run`, `npm run lint`, `npx tsc --noEmit` → PASS. Check the page in the browser with a stubbed `/api/review` response.
- [ ] **Step 5: Commit** `feat: count and show grouped problems on review page`, then ship. A paid live check (demo tender + bid, expecting R-010 and R-027 in one group) only with the user's OK.
