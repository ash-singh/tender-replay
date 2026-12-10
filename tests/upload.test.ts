import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkPdf, fileSize, MAX_UPLOAD_BYTES } from "../lib/replay/upload";
import { LIMITS } from "../lib/replay/review";

const f = (name: string, type: string, size = 1000) => ({ name, type, size });

describe("checkPdf: what the drop zone accepts", () => {
  it("accepts a PDF by type or by extension", () => {
    expect(checkPdf(f("tender.pdf", "application/pdf"))).toBeNull();
    expect(checkPdf(f("TENDER.PDF", ""))).toBeNull();
  });
  it("turns away Word files with the save-as-PDF hint", () => {
    expect(checkPdf(f("bid.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"))).toMatch(/save it as PDF/i);
  });
  it("turns away a file over the server's limit before uploading it", () => {
    expect(checkPdf(f("big.pdf", "application/pdf", MAX_UPLOAD_BYTES + 1))).toMatch(/over 25 MB/);
  });
  it("uses the same limit as the server", () => expect(LIMITS.maxBytes).toBe(MAX_UPLOAD_BYTES));
});

describe("fileSize", () => {
  it("reads naturally", () => {
    expect(fileSize(900)).toBe("1 KB");
    expect(fileSize(2.5 * 1024 * 1024)).toBe("2.5 MB");
  });
});

describe("bid check form", () => {
  const page = readFileSync(path.join(__dirname, "..", "app", "review", "ReviewForm.tsx"), "utf8");
  it("lets you drop a PDF on the tender and bid fields", () => {
    expect(page).toContain("onDrop=");
    expect(page).toMatch(/<DropZone[^>]*name="tender"/);
    expect(page).toMatch(/<DropZone[^>]*name="bid"/);
  });
  it("a PDF dropped beside the zones doesn't open in the tab and lose the form", () => {
    expect(page).toContain('window.addEventListener("drop"');
  });
});
