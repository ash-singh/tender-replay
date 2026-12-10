import { z } from "zod";
import { callJson, FAST_MODEL, type CallJson } from "./llm";
import { renderPages } from "./ingest";
import { CANNOT_CHECK, Finding, NOT_CHECKED, type Page, type Requirement } from "./schemas";

export { NOT_CHECKED };

const SYSTEM = `You are a tender compliance reviewer checking a submitted bid against a requirement matrix, as the buyer's evaluator would at the opening of tenders. For each requirement decide:
- met: the bid satisfies it, with evidence you can quote
- partial: addressed but incomplete or ambiguous
- missing: the tender requires it in the bid and there is no evidence anywhere in the bid
- non_compliant: the bid contradicts it (wrong value, below threshold, expired, over limit, signed by someone not authorised, required signature missing)
- unverifiable: the evidence should be on a page that could not be read, so you cannot tell whether it complies. Use it only when a bid page is marked [page illegible], "not read" or "could not be read" (or the relevant passage is marked [illegible]) and that page is where the evidence would be. Never use it just because evidence is absent: absent evidence is missing.

What to flag. Flag only what the tender requires the bid to contain or comply with at submission. Do not invent stricter evidence than the tender asks for:
- Evidence the tender says may or will be requested later (for example from the successful tenderer, before signature, or "upon request") is not a bid deliverable: mark it met and say so.
- A sworn declaration the tender accepts (such as the Declaration of Honour covering exclusion grounds, independence or nationality) is sufficient evidence for what it declares, unless the bid itself contradicts it. Do not demand extra copies, identity documents or separate statements the tender does not list.
- Thresholds are minimums: a value at or above the minimum is met, even if another part of the bid claims a higher value. Flag a discrepancy only when the lower value fails the requirement.
- Processes on the buyer's side or outside the bid (submission channel, evaluation scores and thresholds, clarification questions, optional site visits) are not bid deliverables: mark them met and say they are not a bid deliverable.
- For formatting that plain text cannot show (font, typeface size, paper size, margins), judge only what is visible: if everything visible complies, mark it met and note what could not be checked from text.

Scanned pages and signatures. Pages that were scanned were transcribed by OCR; they start with "[OCR page N]". They are as much part of the bid as any other page: never call a document blank, not visible or not provided when an OCR page contains it. OCR may garble a few characters, so never fail a requirement on one odd character. Text pages that carry a pasted signature or stamp end with a "[Visual check of page N]" line. The markers [signature present: name], [signature line empty: name], [stamp/seal present] and [handwritten: ...] describe what is on the page. A typed name with no marker does not prove the page is unsigned: treat a signature as missing only when a page is marked [signature line empty], or when a page the tender requires to be signed (such as a declaration or the tender form) is marked "[no signature or stamp]". On any other page "[no signature or stamp]" is not a finding. Check that the names on signatures, powers of attorney and declarations match each other and the bidder.

The status must agree with your reason: if anything required is absent, below a threshold, over a limit, expired or contradicted, the status is never met. A consequence stated in the tender, such as exclusion, applies whatever the requirement looks like.
Write reasons for the bidder in plain words; never mention field names, flags or the requirement schema.
Compare numbers, dates and limits exactly; check expiry dates against the submission deadline. bidEvidence must be a short verbatim quote from the bid ("" if none). bidPage is the <page n> of the evidence, or null. Return exactly one finding per requirement id given.`;

const Out = z.object({ findings: z.array(Finding) });

/** Markers ingest writes on a page it could not read at all (OCR said illegible, failed, or the page was over the cap). */
const UNREADABLE = /\[page illegible\]|not read, OCR limit reached|could not be read\. Its content cannot be verified/;
export const hasUnreadablePage = (pages: Page[]) => pages.some((p) => UNREADABLE.test(p.text));
/** OCR marks a single word or passage it cannot read with "[illegible]". */
const ILLEGIBLE_PASSAGE = /\[illegible\]/;

/** "Page unreadable" (unverifiable) is only true when a bid page really could not be read, or when the finding cites
 *  a page with an illegible passage. Otherwise the model meant "cannot tell from the bid": say that instead, so it
 *  is not shown as an unreadable scan. */
export function guardUnverifiable(findings: Finding[], bidPages: Page[]): Finding[] {
  if (hasUnreadablePage(bidPages)) return findings;
  const illegible = new Set(bidPages.filter((p) => ILLEGIBLE_PASSAGE.test(p.text)).map((p) => p.n));
  return findings.map((f) =>
    f.status === "unverifiable" && !f.reason.startsWith(CANNOT_CHECK) && !(f.bidPage !== null && illegible.has(f.bidPage))
      ? { ...f, reason: `${CANNOT_CHECK}: ${f.reason}` }
      : f,
  );
}

export async function checkBid(reqs: Requirement[], bidPages: Page[], llm: CallJson = callJson): Promise<Finding[]> {
  const bid = renderPages(bidPages);
  const batches: Requirement[][] = [];
  for (let i = 0; i < reqs.length; i += 15) batches.push(reqs.slice(i, i + 15));
  const results = await Promise.all(
    batches.map((batch) =>
      llm({
        model: FAST_MODEL,
        system: SYSTEM,
        user: `<bid>\n${bid}\n</bid>\n\n<requirements>\n${JSON.stringify(batch, null, 1)}\n</requirements>`,
        schema: Out,
      }),
    ),
  );
  const byId = new Map(guardUnverifiable(results.flatMap((r) => r.findings), bidPages).map((f) => [f.reqId, f]));
  return reqs.map(
    (r) => byId.get(r.id) ?? { reqId: r.id, status: "missing", bidPage: null, bidEvidence: "", reason: NOT_CHECKED },
  );
}