# Group duplicate problems on /review: design (short)

Requested by the user 2026-12-10, after the live run counted turnover (R-010) and parent company guarantee (R-027) as two problems when they are one issue for the bidder.

## Intent
The headline and the problem list should count **issues a bidder has to fix**, not requirement rows. A bidder seeing "9 could exclude you" when it is really 8 loses trust in the number.

## Goals / non-goals / anti-goals
- Goals: group problem findings that share one cause or one fix; headline counts groups; each group shows its requirement rows underneath.
- Non-goals: grouping in the replay/demo scorecard (scoring stays per requirement); grouping "met" rows; export; changing extraction (requirements stay atomic).
- Anti-goals: a grouping failure must never fail or blank a review (fall back to one group per problem); grouping must never hide a problem (every problem reqId appears in exactly one group); no change to replay scores or `results/*.json`.

## Approaches
- **One extra fast-model call after checking, on problems only (chosen):** only the model can see that "turnover below £600k" and "no parent company guarantee" are one issue. Small input (problem rows only), so cheap and quick.
- Deterministic rules (same tender page, similar words): misses the real case (different pages, different words). Rejected.
- Merge at extraction: changes atomic requirements and therefore replay scoring. Rejected earlier.

## Design
- `groupProblems(requirements, findings, llm)` runs only in the /review path, after `checkBid`, only when there are 2+ problems. Model: FAST_MODEL; uncached `callClaude` (store nothing).
- The model returns `groups: [{ title, reqIds[] }]`. `title` is a short plain-English name of the issue for the bidder.
- Code validates: unknown ids dropped; an id in two groups stays in the first; any problem id left out becomes its own group (title = requirement text); empty groups dropped. On any error, one group per problem.
- A group's consequence is exclusion if any member is exclusion, else points. Its order is by its worst member status.
- Headline: `${n} could exclude you · ${m} cost points` now counts groups. Under each heading each group shows its title, then its member rows as today. A single-member group looks like today's row.
- API response gains `groups: { title: string; reqIds: string[] }[] | null` (null when there's no bid). The client page uses it; with no groups it falls back to one per problem.
