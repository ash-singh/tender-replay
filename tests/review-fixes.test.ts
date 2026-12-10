import { readFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { guardUnverifiable } from "../lib/replay/check";
import { PageLimitError, parsePdf } from "../lib/replay/ingest";
import type { CallJson } from "../lib/replay/llm";
import { groupByCause } from "../lib/replay/merge";
import { needsMarks, ocrFlaggedPages, type OcrPage } from "../lib/replay/ocr";
import { CANNOT_CHECK, type Finding } from "../lib/replay/schemas";
import { mostSevere } from "../lib/replay/summary";
import { FIXTURES } from "./helpers";

const pdf = (name: string) => new Uint8Array(readFileSync(path.join(FIXTURES, "pdf", name)));
const f = (reqId: string, status: Finding["status"], bidPage: number | null = null): Finding =>
  ({ reqId, status, bidPage, bidEvidence: "", reason: `reason ${reqId}` });
const calls: number[] = [];
const neverOcr: OcrPage = async (_b, n) => { calls.push(n); return "[signature present]"; };
const pages = [{ n: 1, text: "Signature: Jan Novak" }, { n: 2, text: "" }];

describe("signature cues are whole words", () => {
  const logo = { images: 1, paths: 0 };
  const long = (s: string) => `${s} ${"Our team brings the experience the contracting authority asked for. ".repeat(2)}`;
  it.each(["significant experience", "signal processing", "signing ceremony", "sealed envelope", "Name: Jan Novak", "Firma ABC s.r.o."])(
    "no visual check for %s", (s) => expect(needsMarks(long(s), logo)).toBe(false));
  it.each(["Signature:", "Signed by Jan Novak", "Podpis:", "Unterschrift", "Signé à Paris", "Company stamp",
    "Signatures:", "Authorised signatories", "stamps and seals", "Unterschriften", "datum podpisu", "podpisy", "podpisem"])(
    "visual check for %s", (s) => expect(needsMarks(long(s), logo)).toBe(true));
});

describe("OCR never fails the review when pdf-lib cannot open the file", () => {
  it("marks flagged pages unreadable and leaves signature pages as they are", async () => {
    const { pages: out, report } = await ocrFlaggedPages(new Uint8Array([1, 2, 3]), pages, [2], neverOcr, { markPages: [1] });
    expect(out[0].text).toBe("Signature: Jan Novak");
    expect(out[1].text).toMatch(/could not be read/);
    expect(report).toEqual({ read: [], skipped: [], failed: [2], marked: [] });
    expect(calls).toEqual([]);
  });

  it("does not send encrypted page streams to OCR", async () => {
    const doc = await PDFDocument.load(pdf("scanned.pdf"));
    doc.context.trailerInfo.Encrypt = doc.context.obj({ Filter: "Standard", V: 1, R: 2 });
    const encrypted = await doc.save({ useObjectStreams: false });
    expect((await PDFDocument.load(encrypted, { ignoreEncryption: true })).isEncrypted).toBe(true);
    const { pages: out, report } = await ocrFlaggedPages(encrypted, pages, [2], neverOcr, { markPages: [1] });
    expect(out[1].text).toMatch(/could not be read/);
    expect(report.failed).toEqual([2]);
    expect(calls).toEqual([]);
  });
});

describe("one [illegible] word does not make every unverifiable finding a scan problem", () => {
  const bid = [{ n: 1, text: "[OCR page 1]\nDated 12 [illegible] 2026" }, { n: 2, text: "Price schedule" }];
  it("relabels a finding that does not cite the page with the illegible word", () => {
    expect(guardUnverifiable([f("R-1", "unverifiable")], bid)[0].reason).toBe(`${CANNOT_CHECK}: reason R-1`);
  });
  it("keeps it when the cited page has the illegible passage", () => {
    expect(guardUnverifiable([f("R-1", "unverifiable", 1)], bid)[0].reason).toBe("reason R-1");
  });
});

describe("cause groups", () => {
  it("a dropped group does not use up ids a later group needs", async () => {
    const llm = (async () => ({ groups: [
      { cause: "bad", reqIds: ["R-1", "R-99"] },
      { cause: "Unsigned declaration", reqIds: ["R-1", "R-2"] },
    ] })) as unknown as CallJson;
    const groups = await groupByCause([f("R-1", "missing"), f("R-2", "missing")], [], llm);
    expect(groups).toEqual([{ cause: "Unsigned declaration", reqIds: ["R-1", "R-2"] }]);
  });
});

describe("folded rows show the most severe status", () => {
  it("picks missing over partial whatever the order", () => {
    expect(mostSevere([f("R-3", "partial"), f("R-7", "missing")]).status).toBe("missing");
    expect(mostSevere([f("R-3", "partial"), f("R-4", "non_compliant")]).status).toBe("non_compliant");
  });
});

describe("page limit before the slow work", () => {
  it("stops at the page count when over the limit", async () => {
    await expect(parsePdf(pdf("bid-with-scan.pdf"), { maxPages: 2 })).rejects.toEqual(new PageLimitError(3));
    expect((await parsePdf(pdf("bid-with-scan.pdf"), { maxPages: 3 })).pages).toHaveLength(3);
  });
});
