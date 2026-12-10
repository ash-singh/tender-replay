import { readFile } from "node:fs/promises";
import { extractText, getDocumentProxy, getResolvedPDFJS } from "unpdf";
import {
  describeDrawings, emptyOcrReport, hasSignatureCue, meaningfulChars, needsMarks, needsOcr, OCR_LIMITS, ocrFlaggedPages,
  type OcrPage, type OcrReport,
} from "./ocr";
import type { Page } from "./schemas";

/** A PDF read for its text layer, with the pages that look like scans (no text, but something drawn), and, when
 *  asked for, text pages with a signature block and an image (the signature or stamp may be that image). */
export type ParsedPdf = { bytes: Uint8Array; pages: Page[]; scanned: number[]; marks: number[] };

/** The PDF has more pages than allowed. Thrown before any text or drawing is read. */
export class PageLimitError extends Error {
  constructor(readonly pages: number) {
    super(`PDF has ${pages} pages`);
  }
}

/** Parse PDF bytes in memory (uploads are never written to disk). No Claude call.
 *  `signatures`: also find pages for a signature/stamp check (bids, not tenders).
 *  `maxPages`: throw PageLimitError before the slow per-page work when the PDF is longer. */
export async function parsePdf(
  bytes: Uint8Array, { signatures = false, maxPages = Infinity }: { signatures?: boolean; maxPages?: number } = {},
): Promise<ParsedPdf> {
  // pdf.js may detach the buffer it is given: keep our own copy for OCR.
  const pdf = await getDocumentProxy(bytes.slice());
  if (pdf.numPages > maxPages) throw new PageLimitError(pdf.numPages);
  const { text } = await extractText(pdf, { mergePages: false });
  const pages = text.map((t, i) => ({ n: i + 1, text: t.replace(/[ \t]+/g, " ").trim() }));
  const { OPS } = await getResolvedPDFJS();
  // Reading drawing operators is slow: only for pages short of text, or with a signature block when asked.
  const look = pages.filter((p) => meaningfulChars(p.text) < OCR_LIMITS.minChars || (signatures && hasSignatureCue(p.text)));
  const drawings = await describeDrawings(pdf, OPS as unknown as Record<string, number>, look.map((p) => p.n));
  const scanned = pages.filter((p, i) => needsOcr(p.text, drawings[i])).map((p) => p.n);
  const marks = signatures ? pages.filter((p, i) => needsMarks(p.text, drawings[i])).map((p) => p.n) : [];
  return { bytes, pages, scanned, marks };
}

/** OCR the scanned pages of a parsed PDF and check signature pages (this calls Claude). */
export async function withOcr(parsed: ParsedPdf, ocr: OcrPage, opts?: { maxPages?: number; maxMarkPages?: number; concurrency?: number }) {
  return ocrFlaggedPages(parsed.bytes, parsed.pages, parsed.scanned, ocr, { ...opts, markPages: parsed.marks });
}

export async function pdfToPages(file: string, ocr?: OcrPage, signatures = false): Promise<Page[]> {
  return (await pdfBytesToPages(new Uint8Array(await readFile(file)), ocr, signatures)).pages;
}

/** Text of every page; with `ocr`, scanned pages are transcribed and tagged "[OCR page N]". */
export async function pdfBytesToPages(bytes: Uint8Array, ocr?: OcrPage, signatures = false): Promise<{ pages: Page[]; ocr: OcrReport }> {
  const parsed = await parsePdf(bytes, { signatures: signatures && !!ocr });
  if (!ocr) return { pages: parsed.pages, ocr: emptyOcrReport() };
  const { pages, report } = await withOcr(parsed, ocr);
  return { pages, ocr: report };
}

/** Load .pdf, or .md/.txt where pages are split by a line containing only "---page---". */
export async function loadPages(file: string, ocr?: OcrPage, signatures = false): Promise<Page[]> {
  if (file.endsWith(".pdf")) return pdfToPages(file, ocr, signatures);
  const raw = await readFile(file, "utf8");
  return raw.split(/^\s*---page---\s*$/m).map((t, i) => ({ n: i + 1, text: t.trim() }));
}

export function chunkPages(pages: Page[], size = 15): Page[][] {
  const out: Page[][] = [];
  for (let i = 0; i < pages.length; i += size) out.push(pages.slice(i, i + size));
  return out;
}

export const renderPages = (pages: Page[]) =>
  pages.map((p) => `<page n="${p.n}">\n${p.text}\n</page>`).join("\n");
