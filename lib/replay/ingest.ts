import { readFile } from "node:fs/promises";
import { extractText, getDocumentProxy } from "unpdf";
import type { Page } from "./schemas";

export async function pdfToPages(file: string): Promise<Page[]> {
  return pdfBytesToPages(new Uint8Array(await readFile(file)));
}

/** Parse PDF bytes in memory (used for uploads, which are never written to disk). */
export async function pdfBytesToPages(bytes: Uint8Array): Promise<Page[]> {
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: false });
  return text.map((t, i) => ({ n: i + 1, text: t.replace(/[ \t]+/g, " ").trim() }));
}

/** Load .pdf, or .md/.txt where pages are split by a line containing only "---page---". */
export async function loadPages(file: string): Promise<Page[]> {
  if (file.endsWith(".pdf")) return pdfToPages(file);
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
