import { z } from "zod";
import { callJson, FAST_MODEL, type CallJson } from "./llm";
import { renderPages } from "./ingest";
import { Finding, NOT_CHECKED, type Page, type Requirement } from "./schemas";

export { NOT_CHECKED };

const SYSTEM = `You are a strict tender compliance reviewer checking a submitted bid against a requirement matrix. For each requirement decide:
- met: the bid clearly satisfies it, with evidence you can quote
- partial: addressed but incomplete or ambiguous
- missing: no evidence anywhere in the bid
- non_compliant: the bid contradicts it (wrong value, below threshold, expired, over limit, signed by someone not authorised, required signature missing)
- unverifiable: the evidence should be on a page that could not be read, so you cannot tell whether it complies. Use it only when a bid page is marked [page illegible], "not read" or "could not be read" (or the relevant passage is marked [illegible]) and that page is where the evidence would be. Never use it just because evidence is absent: absent evidence is missing.
Some pages were scanned and transcribed by OCR; they start with "[OCR page N]". They are as much part of the bid as any other page: never call a document blank, not visible or not provided when an OCR page contains it. OCR may garble a few characters, so never fail a requirement on one odd character. Markers on OCR pages describe the scan: [signature present], [signature line empty], [stamp/seal present], [handwritten: ...]. A required signature shown as [signature line empty] is non_compliant. Check that the names on signatures, powers of attorney and declarations match each other and the bidder.
Only flag what the bid itself must contain or comply with. If a requirement is not a bid deliverable (an optional buyer-side process such as asking clarification questions or attending an optional site visit), mark it met and say it is not a bid deliverable. For formatting that plain text cannot show (font, typeface size, paper size, margins), judge only what is visible: if everything visible complies, mark it met and note what could not be checked from text.
The status must agree with your reason: if anything required is absent, below a threshold, over a limit, expired or contradicted, the status is never met. A consequence stated in the tender, such as exclusion, applies whatever the requirement looks like.
Write reasons for the bidder in plain words; never mention field names, flags or the requirement schema.
Compare numbers, dates and limits exactly; check expiry dates against the submission deadline. bidEvidence must be a short verbatim quote from the bid ("" if none). bidPage is the <page n> of the evidence, or null. Return exactly one finding per requirement id given.`;

const Out = z.object({ findings: z.array(Finding) });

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
  const byId = new Map(results.flatMap((r) => r.findings).map((f) => [f.reqId, f]));
  return reqs.map(
    (r) => byId.get(r.id) ?? { reqId: r.id, status: "missing", bidPage: null, bidEvidence: "", reason: NOT_CHECKED },
  );
}
