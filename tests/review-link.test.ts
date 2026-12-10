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

/** Every rejection must happen before any Claude call. */
async function rejected(req: Request, deps: Parameters<typeof handleReview>[1] = {}) {
  const { llm, calls } = fakeLlm();
  const res = await handleReview(req, { llm, limiter: hourlyLimiter(100), ...deps });
  expect(calls).toHaveLength(0);
  return { status: res.status, error: (await res.json()).error as string };
}

describe("tender link input rules", () => {
  it("refuses a file and a link together", async () => {
    const { fetchDeps, seen } = fakeNet();
    const r = await rejected(linkForm({ tenderUrl: "https://example.gov/t.pdf" }, "tender.pdf"), { fetchDeps });
    expect(r.status).toBe(400);
    expect(r.error).toMatch(/file or a link, not both/);
    expect(seen).toHaveLength(0);
  });

  it("asks for a file or a link when neither is given", async () => {
    const r = await rejected(linkForm({}));
    expect(r.status).toBe(400);
    expect(r.error).toMatch(/Upload the tender as a PDF or paste a link/);
  });

  it("ignores a blank link next to a file", async () => {
    const { llm } = fakeLlm();
    const { fetchDeps, seen } = fakeNet();
    const res = await handleReview(linkForm({ tenderUrl: "  " }, "tender.pdf"), { llm, limiter: hourlyLimiter(100), fetchDeps });
    expect(res.status).toBe(200);
    expect(seen).toHaveLength(0);
  });

  it("trims spaces around the link before fetching", async () => {
    const { llm } = fakeLlm();
    const { fetchDeps, seen } = fakeNet();
    const res = await handleReview(linkForm({ tenderUrl: "  https://example.gov/t.pdf \n" }), { llm, limiter: hourlyLimiter(100), fetchDeps });
    expect(res.status).toBe(200);
    expect(seen).toEqual(["https://example.gov/t.pdf"]);
  });

  it("applies the tender page limit to a linked PDF", async () => {
    const { fetchDeps } = fakeNet();
    const r = await rejected(linkForm({ tenderUrl: "https://example.gov/t.pdf" }), { fetchDeps, limits: { maxTenderPages: 1 } });
    expect(r.status).toBe(413);
  });

  it("checks the access code before fetching the link", async () => {
    const { fetchDeps, seen } = fakeNet();
    const r = await rejected(linkForm({ tenderUrl: "https://127.0.0.1/x.pdf", accessCode: "wrong" }), {
      fetchDeps, access: { code: "right-code", production: true },
    });
    expect(r.status).toBe(401);
    expect(seen).toHaveLength(0);
  });

  it("passes the size cap on to the link download", async () => {
    const { fetchDeps } = fakeNet();
    const r = await rejected(linkForm({ tenderUrl: "https://example.gov/t.pdf" }), { fetchDeps, limits: { maxBytes: 100 } });
    expect(r.status).toBe(413);
  });

  it("does not use up the hourly cap on a bad link", async () => {
    const limiter = hourlyLimiter(1);
    const { fetchDeps } = fakeNet("<!doctype html>");
    expect((await rejected(linkForm({ tenderUrl: "https://example.gov/t.pdf" }), { fetchDeps, limiter })).status).toBe(415);
    const { llm } = fakeLlm();
    const ok = await handleReview(linkForm({}, "tender.pdf"), { llm, limiter });
    expect(ok.status).toBe(200);
  });
});
