# Bid verdict + readiness number: design (short)

Approved by the user 2026-12-10, after an organiser's notes described the tool as "upload bid + tender → automatic score (95/100 = go for it; 80/100 = list of ~10 improvements)", with terminology called the critical point. The user decided: **the verdict matters most; the number is a detail.**

## Intent
Give a bidder one clear answer at the top of /review: can I submit this bid? Then the issues to fix (already grouped and split). Use one set of words across the app and the presentation.

## Goals / non-goals / anti-goals
- Goals: verdict at the top of results when a bid is uploaded; small readiness number under it; consistent terminology in the UI; demo page stops using "score" for AI accuracy.
- Non-goals: a feedback loop, suggested rewrites ("change X to Y"), a verdict for tender-only uploads, changes to extraction/checking/grouping prompts or the API.
- Anti-goals: a bid with any could-exclude issue showing a high number or a green/"go" verdict; a number the AI makes up (it must be computed in code from findings); any change to replay scores or results/*.json.

## Approaches
- **Computed in code from the existing summary (chosen):** deterministic, explainable, no extra model call, testable.
- AI-produced score: varies run to run, can't be explained, may contradict the findings. Rejected.
- Number-first (95/100 headline): the user chose verdict-first.

## Design
Verdict (exact copy), from `summarise()` groups:
- any exclusion issue → red **"Not ready: fix N issue(s) that could exclude you"**
- else any points issue → amber **"Ready to submit, but you could win more points (M fix(es))"**
- else any not-checked → amber **"Nearly ready: N requirement(s) not checked"** (never green while something wasn't checked)
- else → green **"Ready to submit"**
Red and amber verdicts carry the line "AI can miss things. Read the tender too."

Bid readiness (small, under the verdict): "Bid readiness NN/100" = round(100 × (met + 0.5 × partial) / checked), where checked = findings whose reason ≠ NOT_CHECKED; partial counts half; missing/non_compliant count 0. **Capped at 49 if any exclusion issue.** No checked findings → no number.

Terminology (UI copy): Tender, Bid, Requirement, Issue (a grouped problem), "Could exclude you", "Costs points", Verdict, Bid readiness. Demo page heading "Scorecard vs. real outcome" → "How accurate the AI was"; home link "View scorecard →" → "See how accurate the AI was →". The existing headline line stays under the verdict as the section summary.
