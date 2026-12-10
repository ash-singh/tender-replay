import { z } from "zod";
import { callJson, FAST_MODEL, type CallJson } from "./llm";
import { chunkPages, renderPages } from "./ingest";
import { Requirement, type Page } from "./schemas";

const SYSTEM = `You are a public-procurement compliance analyst. From tender documents, extract every requirement a bidder must satisfy to avoid exclusion or score loss: eligibility/selection criteria (turnover, insurance, certifications, references), mandatory documents and declarations, format rules (page limits, language, file naming, signatures), technical/specification must-haves, commercial terms (pricing forms, bid validity, payment), and deadlines. One atomic requirement per item. Quote thresholds exactly (amounts, dates, counts). Ignore buyer-side obligations and pure background text. Requirements hidden in annexes or footnotes matter most.
consequence: exclusion for pass/fail rules, eligibility, mandatory documents and anything the tender says will lead to exclusion, rejection or disqualification ("will be excluded", "will be rejected", "will be disqualified"); score_loss for scored or evaluated answers. A requirement that belongs to a scored or weighted question is score_loss, however it is worded, even if it says the bidder must do something. If the tender states no consequence, use exclusion.`;

const Out = z.object({ requirements: z.array(Requirement.omit({ id: true })) });

export async function extractRequirements(tenderPages: Page[], llm: CallJson = callJson): Promise<Requirement[]> {
  const chunks = chunkPages(tenderPages, 15);
  const results = await Promise.all(
    chunks.map((chunk) =>
      llm({
        model: FAST_MODEL,
        system: SYSTEM,
        user: `Tender pages:\n${renderPages(chunk)}\n\nExtract the requirements. sourcePage = the <page n> where it is stated.`,
        schema: Out,
      }),
    ),
  );
  const seen = new Set<string>();
  const all: Requirement[] = [];
  for (const r of results.flatMap((x) => x.requirements)) {
    const norm = r.text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (seen.has(norm)) continue;
    seen.add(norm);
    all.push({ ...r, id: `R-${String(all.length + 1).padStart(3, "0")}` });
  }
  return all;
}
