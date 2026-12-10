import { describe, expect, it } from "vitest";
import { handleReview, hourlyLimiter } from "../lib/replay/review";
import { handleRun } from "../lib/replay/run";
import { fakeLlm, upload } from "./helpers";

/** Deployed, the app has no login: a shared access code is what stops strangers spending the API credit. */
async function review(code: string | null, access: { code?: string; production: boolean }) {
  const req = upload({ tender: "tender.pdf" });
  const form = await req.formData();
  if (code !== null) form.append("accessCode", code);
  const { llm, calls } = fakeLlm();
  const limiter = hourlyLimiter(100);
  const res = await handleReview(new Request(req.url, { method: "POST", body: form }), { llm, limiter, access });
  return { status: res.status, body: await res.json(), calls };
}

describe("access code", () => {
  const prod = { code: "open-sesame-42", production: true };

  it("rejects a review with no code, before any Claude call", async () => {
    const r = await review(null, prod);
    expect(r.status).toBe(401);
    expect(r.body.error).toMatch(/access code/i);
    expect(r.calls).toHaveLength(0);
  });

  it("rejects a wrong code", async () => {
    const r = await review("guess", prod);
    expect(r.status).toBe(401);
    expect(r.calls).toHaveLength(0);
  });

  it("accepts the right code", async () => {
    const r = await review("open-sesame-42", prod);
    expect(r.status).toBe(200);
  });

  it("a wrong code does not use up the hourly cap", async () => {
    const limiter = hourlyLimiter(1);
    const { llm } = fakeLlm();
    const send = async (code: string) => {
      const form = await upload({ tender: "tender.pdf" }).formData();
      form.append("accessCode", code);
      return handleReview(new Request("http://localhost/api/review", { method: "POST", body: form }), { llm, limiter, access: prod });
    };
    expect((await send("guess")).status).toBe(401);
    expect((await send("open-sesame-42")).status).toBe(200);
  });

  it("refuses all reviews in production when no code is configured", async () => {
    const r = await review("anything", { code: undefined, production: true });
    expect(r.status).toBe(503);
    expect(r.calls).toHaveLength(0);
  });

  it("needs no code locally when none is configured", async () => {
    const r = await review(null, { code: undefined, production: false });
    expect(r.status).toBe(200);
  });
});

describe("replay run endpoint", () => {
  const body = () => new Request("http://localhost/api/run", { method: "POST", body: JSON.stringify({ caseId: "demo" }) });

  it("is switched off in production so the deployed demo cannot spend credit", async () => {
    let ran = false;
    const res = await handleRun(body(), { production: true, run: async () => { ran = true; return { scorecard: {} }; } });
    expect(res.status).toBe(403);
    expect(ran).toBe(false);
  });

  it("still runs locally", async () => {
    const res = await handleRun(body(), { production: false, run: async () => ({ scorecard: { recall: 1 } }) });
    expect(res.status).toBe(200);
    expect((await res.json()).scorecard).toEqual({ recall: 1 });
  });
});
