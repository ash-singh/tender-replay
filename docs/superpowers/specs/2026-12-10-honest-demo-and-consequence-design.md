# Honest demo page + "excluded vs points" rating: design (short)

Approved by the user 2026-12-10 (items 1–2 of the UX follow-up order agreed with the tender-expert review).

## Intent
1. Don't show claims that aren't real: the human baseline is a placeholder, and the Re-run button always fails in production.
2. Tell a bidder which problems would get the bid **excluded** and which only **cost points**. Today every problem gets the same red badge.

## Goals / non-goals / anti-goals
- Goals: hide the placeholder human-baseline cards; hide Re-run when replay runs are off; add a per-requirement consequence; order and count findings by it on /review; fix the internal wording leaking into reasons (for example "despite the non-mandatory flag").
- Non-goals: grouping duplicate findings, export, layout, privacy copy, the met-with-negative-reason guard (later items).
- Anti-goals: a pass/fail rule silently filed under "points" (worse than an over-cautious "exclusion"); any change to how answer-key issues match requirements, or to replay scores; a paid re-run just to fill in the new field.

## Approaches
- **Consequence from extraction** (chosen): the model reads the tender's stated consequence. It works for end users, who have no answer key.
- From the answer key: only exists for replay cases, so it's useless for bidders. Rejected.
- Keyword rules in code ("or be excluded"): brittle across tender wording. Rejected, though the extraction prompt names these cues.

## Design
- `Requirement.mandatory: boolean` is replaced by `consequence: "exclusion" | "score_loss"`. Extraction prompt: pass/fail, "must", "will be excluded/rejected/disqualified", eligibility and mandatory documents → exclusion. Scored/evaluated quality answers → score_loss. **If the tender states no consequence, use exclusion.**
- Old stored results and cache entries lack the field. Read them leniently: `consequence ?? (mandatory === false ? "score_loss" : "exclusion")`. No paid re-run.
- Checker prompt: drop "The mandatory field…" sentence. Add: reasons are written for the bidder in plain words and never mention field names or flags. Keep the rule that a stated consequence applies.
- /review results: problems split into "Could get your bid thrown out" (exclusion) first, then "Will cost you points". Headline "N could exclude you · M cost points" (only non_compliant/missing/partial count; "Not checked" stays separate). The requirements table shows "exclusion"/"points" instead of "· mandatory".
- Demo page: hide the "Human recall" stat and the "Humans missed it" box when the human review is a placeholder (reviewer starts with "placeholder", case-insensitive) or absent: hidden, not "–". Future replay runs treat a placeholder review as no review.
- Home page: Re-run / Run replay button hidden when replay runs are off (production).
