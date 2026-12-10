import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { handleReview, hourlyLimiter } from "../lib/replay/review";
import { FIXTURES, fakeLlm } from "./helpers";

const pdfBytes = (name: string) => new Uint8Array(readFileSync(path.join(FIXTURES, "pdf", name)));

/** A fake network: one public host serving the given bytes. No real DNS or HTTP. */
function fakeNet(body: Uint8Array | string = pdfBytes("tender.pdf")) {
  const seen: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    seen.push(String(input));
    return new Response(body as BodyInit, { status: 200 });
  }) as typeof fetch;
  const lookup = async () => ["93.184.216.34"];
  return { fetchDeps: { fetchImpl, lookup }, seen };
}

function linkForm(fields: Record<string, string>, tenderFile?: string): Request {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  if (tenderFile) {
    const bytes = readFileSync(path.join(FIXTURES, "pdf", tenderFile));
    form.append("tender", new File([bytes], tenderFile, { type: "application/pdf" }));
  }
  return new Request("http://localhost/api/review", { method: "POST", body: form });
}

describe("tender given as a link", () => {
  it("reviews a tender given as a link", async () => {
    const { llm } = fakeLlm();
    const { fetchDeps, seen } = fakeNet();
    const res = await handleReview(linkForm({ tenderUrl: "https://example.gov/t.pdf" }), {
      llm, limiter: hourlyLimiter(100), fetchDeps,
    });
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(seen).toEqual(["https://example.gov/t.pdf"]);
    expect(body.tenderPages).toBe(2);
    expect(body.requirements).toHaveLength(2);
    expect(body.bidPages).toBeNull();
  });
});

export { fakeNet, linkForm, pdfBytes };
