import { readFile } from "node:fs/promises";
import { extractText, getDocumentProxy, getResolvedPDFJS } from "unpdf";
import { describeDrawings, emptyOcrReport, meaningfulChars, needsOcr, OCR_LIMITS, ocrFlaggedPages, type OcrPage, type OcrReport } from "./ocr";
import type { Page } from "./schemas";

/** A PDF read for its text layer, with the pages that look like scans (no text, but something drawn). */
export type ParsedPdf = { bytes: Uint8Array; pages: Page[]; scanned: number[] };

/** Parse PDF bytes in memory (uploads are never written to disk). No Claude call. */
export async function parsePdf(bytes: Uint8Array): Promise<ParsedPdf> {
  // pdf.js may detach the buffer it is given: keep our own copy for OCR.
  const pdf = await getDocumentProxy(bytes.slice());
  const { text } = await extractText(pdf, { mergePages: false });
  const pages = text.map((t, i) => ({ n: i + 1, text: t.replace(/[ \t]+/g, " ").trim() }));
  const { OPS } = await getResolvedPDFJS();
  const short = pages.filter((p) => meaningfulChars(p.text) < OCR_LIMITS.minChars).map((p) => p.n);
  const drawings = await describeDrawings(pdf, OPS as unknown as Record<string, number>, short);
  const scanned = pages.filter((p, i) => needsOcr(p.text, drawings[i])).map((p) => p.n);
  return { bytes, pages, scanned };
}

/** OCR the scanned pages of a parsed PDF (this calls Claude). */
export async function withOcr(parsed: ParsedPdf, ocr: OcrPage, opts?: { maxPages?: number; concurrency?: number }) {
  return ocrFlaggedPages(parsed.bytes, parsed.pages, parsed.scanned, ocr, opts);
}

export async function pdfToPages(file: string, ocr?: OcrPage): Promise<Page[]> {
  return (await pdfBytesToPages(new Uint8Array(await readFile(file)), ocr)).pages;
}

/** Text of every page; with `ocr`, scanned pages are transcribed and tagged "[OCR page N]". */
export async function pdfBytesToPages(bytes: Uint8Array, ocr?: OcrPage): Promise<{ pages: Page[]; ocr: OcrReport }> {
  const parsed = await parsePdf(bytes);
  if (!ocr) return { pages: parsed.pages, ocr: emptyOcrReport() };
  const { pages, report } = await withOcr(parsed, ocr);
  return { pages, ocr: report };
}

/** Load .pdf, or .md/.txt where pages are split by a line containing only "---page---". */
export async function loadPages(file: string, ocr?: OcrPage): Promise<Page[]> {
  if (file.endsWith(".pdf")) return pdfToPages(file, ocr);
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
