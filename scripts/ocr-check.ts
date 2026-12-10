/** Show which pages of a PDF are scans and what OCR reads on them.
 *  npx tsx --env-file=.env.local scripts/ocr-check.ts <file.pdf>          # OCR with Claude (needs ANTHROPIC_API_KEY)
 *  npx tsx scripts/ocr-check.ts <file.pdf> --dry                          # detection only, no API call */
import { readFile } from "node:fs/promises";
import { parsePdf, withOcr } from "../lib/replay/ingest";
import { claudeOcr } from "../lib/replay/ocr";

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file) { console.error("Usage: npx tsx scripts/ocr-check.ts <file.pdf> [--dry]"); process.exit(1); }
  const parsed = await parsePdf(new Uint8Array(await readFile(file)));
  console.log(`${parsed.pages.length} pages; scanned (need OCR): ${parsed.scanned.length ? parsed.scanned.join(", ") : "none"}`);
  if (flag === "--dry" || !parsed.scanned.length) return;
  const t0 = Date.now();
  const { pages, report } = await withOcr(parsed, claudeOcr);
  console.log(`OCR in ${((Date.now() - t0) / 1000).toFixed(1)} s: read ${report.read.join(", ") || "none"}; skipped ${report.skipped.join(", ") || "none"}; failed ${report.failed.join(", ") || "none"}\n`);
  for (const n of [...report.read, ...report.failed, ...report.skipped].sort((a, b) => a - b)) {
    const text = pages[n - 1].text;
    console.log(`--- page ${n} ---\n${text.slice(0, 600)}${text.length > 600 ? " …" : ""}\n`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
