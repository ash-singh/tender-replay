import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { handleReview, hourlyLimiter } from "../lib/replay/review";
import { FIXTURES, fakeLlm, upload, uploadRaw } from "./helpers";

const pdf = (name: string) => new Uint8Array(readFileSync(path.join(FIXTURES, "pdf", name))) as Uint8Array<ArrayBuffer>;

/** Every rejection must happen before any Claude call: a rejected upload costs nothing. */
async function rejected(req: Request, deps: Parameters<typeof handleReview>[1] = {}) {
  const { llm, calls } = fakeLlm();
  const res = await handleReview(req, { llm, limiter: hourlyLimiter(100), ...deps });
  expect(calls).toHaveLength(0);
  return { status: res.status, error: (await res.json()).error as string };
}

describe("review upload guards", () => {
  it("rejects a request with no tender", async () => {
    const r = await rejected(uploadRaw([{ field: "bid", bytes: pdf("bid.pdf"), name: "bid.pdf" }]));
    expect(r.status).toBe(400);
    expect(r.error).toMatch(/tender/i);
  });

  it("does not accept the tender as a link: asks for an upload and fetches nothing", async () => {
    const form = new FormData();
    form.append("tenderUrl", "https://example.com/tender.pdf");
    const { llm, calls } = fakeLlm();
    const res = await handleReview(new Request("http://localhost/api/review", { method: "POST", body: form }), { llm });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Upload the tender as a PDF.");
    expect(calls).toHaveLength(0);
  });

  it("rejects a file that is not a PDF, whatever its name says", async () => {
    const r = await rejected(uploadRaw([{ field: "tender", bytes: "PK\u0003\u0004 word file", name: "tender.pdf" }]));
    expect(r.status).toBe(415);
    expect(r.error).toMatch(/PDF/);
  });

  it("rejects a file over the size limit before reading it", async () => {
    const r = await rejected(upload({ tender: "tender.pdf" }), { limits: { maxBytes: 100 } });
    expect(r.status).toBe(413);
  });

  it("rejects a tender over the page limit", async () => {
    const r = await rejected(upload({ tender: "tender.pdf" }), { limits: { maxTenderPages: 1 } });
    expect(r.status).toBe(413);
    expect(r.error).toMatch(/2 pages/);
  });

  it("rejects a draft bid over its page limit", async () => {
    const r = await rejected(upload({ tender: "tender.pdf", bid: "tender.pdf" }), { limits: { maxBidPages: 1 } });
    expect(r.status).toBe(413);
    expect(r.error).toMatch(/bid/i);
  });

  it("rejects a scanned PDF with no text instead of reporting zero requirements", async () => {
    const r = await rejected(upload({ tender: "scanned.pdf" }));
    expect(r.status).toBe(422);
    expect(r.error).toMatch(/text/i);
  });

  it("rejects a broken PDF", async () => {
    const r = await rejected(uploadRaw([{ field: "tender", bytes: "%PDF-1.4 truncated", name: "tender.pdf" }]));
    expect(r.status).toBe(422);
  });

  it("stops at the hourly cap for the whole app", async () => {
    const limiter = hourlyLimiter(1);
    const { llm } = fakeLlm();
    expect((await handleReview(upload({ tender: "tender.pdf" }), { llm, limiter })).status).toBe(200);
    const r = await rejected(upload({ tender: "tender.pdf" }), { limiter });
    expect(r.status).toBe(429);
  });
});
