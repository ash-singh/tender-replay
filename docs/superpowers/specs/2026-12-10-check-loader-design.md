# Check loader: magnifier scanning a page

## Why
The current wait state (tiny spinner + one line of text) looks too plain for the demo, and over a 30–90 s+ wait
people can't tell whether anything is still happening.

## Goals
- A loader that looks good on a demo screen and ties to the start page's magnifier hero.
- Keeps showing visible progress-of-work for the whole wait, however long.

## Non-goals / anti-goals
- No real progress tracking from the server (it doesn't report steps; not changing that).
- No fake percentage bar: a bar stuck at 90% hurts trust more than a plain spinner.
- Status messages must not claim a specific step is happening right now; they describe what the check does.

## Approaches
- **A. Magnifier scans a page (picked).** Panel under the button: a small tender page with text lines, the
  hero magnifier gliding over them, lines ticking as it passes; rotating stage messages; elapsed seconds kept.
  Most distinctive and on-brand; ~half a day, mostly CSS.
- B. Shimmering placeholder results with rotating messages. Simple, but generic and less memorable.
- C. Animated button only. Smallest, but doesn't fix "too plain" and is easy to miss over 90 s.

Picked A: it answers both problems.

## Design
- New `CheckLoader` component in `app/review/`, shown in place of the current spinner line while `busy`.
  Takes `elapsed` and `hasBid`.
- Visual: a card with a mini page (6–8 grey lines, drawn in CSS) and `/visuals/hero-magnifier.png` gliding over
  it in a loop; lines tick (✓) in sequence and the cycle repeats. Brand colours; works in dark mode.
- Messages rotate by elapsed time (~10 s each), last one holds:
  "Reading the tender…" → "Pulling out the requirements…" → (with bid) "Checking your bid against each one…"
  → "Writing up the results…" → after ~90 s: "Big tender, still working…". Messages without a bid skip the bid step.
- Below: "{elapsed}s · usually 30–90 s · Keep this page open." (same facts as today).
- Accessibility: `role="status"` with `aria-live="polite"` on the message only, not the seconds counter.
  `prefers-reduced-motion`: magnifier still, no line ticking; messages still change.
- Button keeps "Checking…" and stays disabled.

## Left to the builder
Exact timings, sizes and the line/tick animation details; tests for which message shows at a given elapsed
time with and without a bid.
