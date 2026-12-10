# Check Loader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the small spinner on the review page with a magnifier-scans-a-page loader and rotating status messages.

**Architecture:** A pure `loaderMessage(elapsed, hasBid)` picks the message; a `CheckLoader` client component renders the
animated card plus message and elapsed line; CSS animation lives in `app/globals.css` next to `.hero-magnifier`.

**Tech Stack:** Next.js 15, React 19, Tailwind, Vitest (source-string tests for UI, as in `tests/ui.test.ts`).

**Spec:** `docs/superpowers/specs/2026-12-10-check-loader-design.md`

## Global Constraints

- No percentage or progress bar.
- Messages describe what the check does; elapsed seconds and "usually 30–90 s" stay visible.
- `prefers-reduced-motion: reduce` → magnifier still, no line ticking; messages still change.
- Only the message is announced (`aria-live="polite"`), never the seconds counter.
- Works in dark mode; reuses `/visuals/hero-magnifier.png` (710×734), `alt=""`.
- Button still reads "Checking…" and stays disabled while busy.

## Review Focus

- Very long checks (300 s+): last message holds, nothing loops back to "Reading the tender…". Test in Task 1.
- No bid uploaded: never shows the "Checking your bid" message. Test in Task 1.
- Screen reader: the seconds counter is outside the live region. Test in Task 2.
- Reduced motion: both the magnifier and line ticks stop. Test in Task 2.
- Error or result after the check: loader disappears (rendered only under `busy`). Test in Task 2.

---

### Task 1: `loaderMessage`

**Files:**
- Create: `app/review/loaderMessage.ts`
- Test: `tests/loader.test.ts`

**Interfaces:**
- Produces: `export function loaderMessage(elapsed: number, hasBid: boolean): string`

Schedule (seconds, inclusive start): with bid — 0 "Reading the tender…", 10 "Pulling out the requirements…",
20 "Checking your bid against each one…", 40 "Writing up the results…", 90 "Big tender, still working…".
Without bid — 0 "Reading the tender…", 10 "Pulling out the requirements…", 30 "Writing up the results…",
90 "Big tender, still working…".

- [ ] **Step 1: Write the failing tests**

```ts
import { describe, expect, it } from "vitest";
import { loaderMessage } from "@/app/review/loaderMessage";

describe("loaderMessage", () => {
  it("starts by reading the tender", () => expect(loaderMessage(0, true)).toBe("Reading the tender…"));
  it("checks the bid only when there is one", () => {
    expect(loaderMessage(25, true)).toBe("Checking your bid against each one…");
    for (let s = 0; s < 400; s += 5) expect(loaderMessage(s, false)).not.toMatch(/bid/);
  });
  it("holds the last message on very long checks", () => {
    expect(loaderMessage(90, true)).toBe("Big tender, still working…");
    expect(loaderMessage(600, false)).toBe("Big tender, still working…");
  });
  it("never goes back to an earlier message", () => {
    const seq = Array.from({ length: 200 }, (_, s) => loaderMessage(s, true));
    const order = [...new Set(seq)];
    seq.forEach((m, i) => i && expect(order.indexOf(m)).toBeGreaterThanOrEqual(order.indexOf(seq[i - 1])));
  });
});
```

- [ ] **Step 2: Run** `npx vitest run tests/loader.test.ts` — expect FAIL (module not found). If `@/app/...` doesn't resolve, use a relative import.
- [ ] **Step 3: Implement** `loaderMessage` in `app/review/loaderMessage.ts` as a table of `[fromSecond, text]` per bid/no-bid, picking the last row whose start ≤ elapsed.
- [ ] **Step 4: Run** `npx vitest run tests/loader.test.ts` — expect PASS.
- [ ] **Step 5: Commit** `feat(ui): loader messages by elapsed time`

### Task 2: `CheckLoader` component, CSS, and wiring

**Files:**
- Create: `app/review/CheckLoader.tsx`
- Modify: `app/review/ReviewForm.tsx:157-162` (replace the spinner `<p role="status">`)
- Modify: `app/globals.css` (add `.check-loader*` rules + keyframes + reduced-motion block, after the hero block)
- Test: `tests/ui.test.ts` (add a `describe("check loader")`)

**Interfaces:**
- Consumes: `loaderMessage(elapsed, hasBid)` from Task 1.
- Produces: `export default function CheckLoader({ elapsed, hasBid }: { elapsed: number; hasBid: boolean })`

Markup: a card (`sm:col-span-2`-width, below the button row) with a mini page of 7 `<span class="check-loader-line">`
lines and the magnifier `<img src="/visuals/hero-magnifier.png" alt="">` in `.check-loader-glass`; beside it
`<p role="status" aria-live="polite">{message}</p>` and a separate `<p>` with
`{elapsed}s · usually 30–90 s · Keep this page open.` CSS: glass glides down the page on a ~7 s loop; each line
gets a ✓/brand tint via staggered `animation-delay` on the same loop. Dark mode via the existing `dark:` classes.

- [ ] **Step 1: Write the failing tests** in `tests/ui.test.ts`:

```ts
describe("check loader", () => {
  const form = read("review/ReviewForm.tsx");
  const loader = read("review/CheckLoader.tsx");
  const css = read("globals.css");
  it("shows only while the check runs", () => {
    expect(form).toMatch(/\{busy && <CheckLoader elapsed=\{elapsed\} hasBid=\{hasBid\} \/>\}/);
  });
  it("announces the message but not the ticking seconds", () => {
    expect(loader).toMatch(/aria-live="polite"[^>]*>\{message\}</);
    expect(loader).toContain("{elapsed}s");
    expect(loader.match(/aria-live/g)).toHaveLength(1);
  });
  it("uses the hero magnifier as decoration", () => {
    expect(loader).toMatch(/src="\/visuals\/hero-magnifier.png" alt=""/);
  });
  it("stops moving for people who reduce motion", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*\.check-loader-glass[\s\S]*animation: none/);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*\.check-loader-line[\s\S]*animation: none/);
  });
  it("has no percentage bar", () => {
    expect(loader).not.toMatch(/%|progress/i);
  });
});
```

Also update the existing "shows how long the check has been running" test to read `CheckLoader.tsx` instead of
`ReviewForm.tsx`.

- [ ] **Step 2: Run** `npx vitest run tests/ui.test.ts` — expect the new tests to FAIL.
- [ ] **Step 3: Implement** `CheckLoader.tsx`, the CSS, and swap it into `ReviewForm.tsx`; keep the button text logic unchanged.
- [ ] **Step 4: Run** `npm test && npm run lint && npx tsc --noEmit` — expect all PASS.
- [ ] **Step 5: Commit** `feat(ui): magnifier loader while the check runs`

### Task 3: See it running

- [ ] **Step 1:** `npm run dev`, open `/review`. To see the loader without a paid run, temporarily force `busy` true
  in the browser (React DevTools) or point the fetch at a slow local stub — do not commit the stub. Check light,
  dark, mobile width (375 px) and reduced motion (DevTools rendering emulation). Screenshot each.
- [ ] **Step 2:** Fix anything off; rerun `npm test && npm run lint`; commit `fix(ui): loader polish` if changed.
