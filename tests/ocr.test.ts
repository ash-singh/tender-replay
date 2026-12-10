import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsePdf, withOcr } from "../lib/replay/ingest";
import { mapLimit, meaningfulChars, needsMarks, needsOcr, type OcrMode, type OcrPage } from "../lib/replay/ocr";
import { handleReview, hourlyLimiter } from "../lib/replay/review";
import { FIXTURES, fakeLlm, upload } from "./helpers";

const pdf = (name: string) => new Uint8Array(readFileSync(path.join(FIXTURES, "pdf", name)));

/** Fake OCR: records which pages it was given and checks each is a real one-page PDF. */
function fakeOcr(text = "DECLARATION OF HONOUR (subcontractor)\nSigned: [signature line empty]", marks = "[signature present: Ing. Tereza Novotna]") {
  const seen: number[] = [];
  const modes: [number, OcrMode][] = [];
  const ocr: OcrPage = async (bytes, n, mode) => {
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    seen.push(n);
    modes.push([n, mode]);
    return mode === "marks" ? marks : text;
  };
  return { ocr, seen, modes };
}

describe("scanned page detection", () => {
  it("ignores page-number stamps when counting text", () => {
    expect(meaningfulChars("Page 2 of 3")).toBe(0);
    expect(meaningfulChars("- 4 -")).toBe(0);
    expect(meaningfulChars("Declaration")).toBe(11);
  });

  it("needs OCR only when there is little text and something drawn", () => {
    expect(needsOcr("Page 2 of 3", { images: 1, paths: 0 })).toBe(true);
    expect(needsOcr("", { images: 0, paths: 0 })).toBe(false); // blank page
    expect(needsOcr("x".repeat(60), { images: 1, paths: 0 })).toBe(false); // real text layer
    expect(needsOcr("", { images: 0, paths: 120 })).toBe(true); // text turned into outlines
  });

  it("asks for a signature check only on text pages with a signature block and an image", () => {
    const form = "We accept the terms of the tender in full. Signature: Name: Ing. Tereza Novotna, Managing Director";
    expect(needsMarks(form, { images: 1, paths: 0 })).toBe(true);
    expect(needsMarks(form, { images: 0, paths: 0 })).toBe(false); // nothing pasted on
    expect(needsMarks("A long technical page about service levels and staffing, with a chart.", { images: 1, paths: 0 })).toBe(false);
  });

  it("finds signature pages only when asked (bids, not tenders)", async () => {
    expect((await parsePdf(pdf("signed-form.pdf"), { signatures: true })).marks).toEqual([1]);
    expect((await parsePdf(pdf("signed-form.pdf"))).marks).toEqual([]);
    expect((await parsePdf(pdf("bid.pdf"), { signatures: true })).marks).toEqual([]);
  });

  it("flags the image-only page of a PDF, not the text page or the blank page", async () => {
    const parsed = await parsePdf(pdf("bid-with-scan.pdf"));
    expect(parsed.pages).toHaveLength(3);
    expect(parsed.scanned).toEqual([2]);
    expect((await parsePdf(pdf("bid.pdf"))).scanned).toEqual([]);
  });
});

describe("OCR of flagged pages", () => {
  it("replaces only flagged pages, tagged with their page number", async () => {
    const { ocr, seen } = fakeOcr();
    const { pages, report } = await withOcr(await parsePdf(pdf("bid-with-scan.pdf")), ocr);
    expect(seen).toEqual([2]);
    expect(report).toEqual({ read: [2], skipped: [], failed: [], marked: [] });
    expect(pages.map((p) => p.n)).toEqual([1, 2, 3]);
    expect(pages[0].text).toContain("Declaration of Honour");
    expect(pages[1].text).toMatch(/^\[OCR page 2\]\n[\s\S]*signature line empty/);
  });

  it("marks pages over the cap as not read, and failed pages as unreadable, without dropping them", async () => {
    const parsed = await parsePdf(pdf("bid-with-scan.pdf"));
    const capped = await withOcr(parsed, fakeOcr().ocr, { maxPages: 0 });
    expect(capped.report.skipped).toEqual([2]);
    expect(capped.pages[1].text).toMatch(/not read/);
    const failing: OcrPage = async () => { throw new Error("boom"); };
    const failed = await withOcr(parsed, failing);
    expect(failed.report.failed).toEqual([2]);
    expect(failed.pages[1].text).toMatch(/could not be read/);
  });

  it("keeps a signature page's text and adds the visual markers after it", async () => {
    const { ocr, modes } = fakeOcr();
    const { pages, report } = await withOcr(await parsePdf(pdf("signed-form.pdf"), { signatures: true }), ocr);
    expect(modes).toEqual([[1, "marks"]]);
    expect(report.marked).toEqual([1]);
    expect(pages[0].text).toMatch(/^Cover letter[\s\S]*Name: Ing\. Tereza Novotna[\s\S]*\n\[Visual check of page 1\] \[signature present: Ing\. Tereza Novotna\]$/);
  });

  it("leaves a signature page as it is when the visual check fails", async () => {
    const parsed = await parsePdf(pdf("signed-form.pdf"), { signatures: true });
    const failing: OcrPage = async () => { throw new Error("boom"); };
    const { pages, report } = await withOcr(parsed, failing);
    expect(pages[0].text).toBe(parsed.pages[0].text);
    expect(report).toEqual({ read: [], skipped: [], failed: [], marked: [] });
  });

  it("runs at most `limit` at once and keeps order", async () => {
    let live = 0, peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (x) => {
      peak = Math.max(peak, ++live);
      await new Promise((r) => setTimeout(r, 5));
      live--;
      return x * 10;
    });
    expect(out).toEqual([10, 20, 30, 40, 50, 60]);
    expect(peak).toBe(2);
  });
});

describe("review endpoint with a scanned bid page", () => {
  it("sends the OCR text to the checker and reports what was read", async () => {
    const { llm, calls } = fakeLlm();
    const { ocr, seen } = fakeOcr();
    const res = await handleReview(upload({ tender: "tender.pdf", bid: "bid-with-scan.pdf" }), { llm, ocr, limiter: hourlyLimiter(100) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(seen).toEqual([2]);
    expect(body.ocr).toEqual({ tender: { read: 0, skipped: [], failed: [], marked: 0 }, bid: { read: 1, skipped: [], failed: [], marked: 0 } });
    expect(calls[1].user).toContain("[OCR page 2]");
    expect(calls[1].user).toContain("signature line empty");
  });

  it("checks signatures on bid pages but never on the tender", async () => {
    const { llm, calls } = fakeLlm();
    const { ocr, modes } = fakeOcr();
    const res = await handleReview(upload({ tender: "signed-form.pdf", bid: "signed-form.pdf" }), { llm, ocr, limiter: hourlyLimiter(100) });
    const body = await res.json();
    expect(modes).toEqual([[1, "marks"]]);
    expect(body.ocr.tender.marked).toBe(0);
    expect(body.ocr.bid.marked).toBe(1);
    expect(calls[0].user).not.toContain("Visual check");
    expect(calls[1].user).toContain("[Visual check of page 1] [signature present");
  });

  it("never OCRs before the hourly cap allows the review", async () => {
    const { ocr, seen } = fakeOcr();
    const { llm } = fakeLlm();
    const res = await handleReview(upload({ tender: "tender.pdf", bid: "bid-with-scan.pdf" }), { llm, ocr, limiter: hourlyLimiter(0) });
    expect(res.status).toBe(429);
    expect(seen).toEqual([]);
  });
});
