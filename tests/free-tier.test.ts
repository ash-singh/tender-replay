import { describe, expect, it } from "vitest";
import {
  BUDGET_MESSAGE, handleReview, hourlyLimiter, isBudgetError, keyedLimiter, windowLimiter, type FreeCaps, type Limits,
} from "../lib/replay/review";
import { FREE_LIMITS } from "../lib/replay/upload";
import { fakeLlm, upload, uploadRaw } from "./helpers";

/** With ACCESS_CODE_REQUIRED off, anyone gets a free check: small files, a few per visitor (IP) and per day.
 *  The code, when given, still lifts those limits. Every refusal comes before any Claude call. */
const open = { code: "open-sesame-42", production: true, required: false };
const caps = (perVisitor = 3, perDay = 30): FreeCaps => ({
  visitor: keyedLimiter(perVisitor, 86_400_000), day: windowLimiter(perDay, 86_400_000),
});

async function check(opts: {
  ip?: string; code?: string; free?: FreeCaps; access?: { code?: string; production: boolean; required?: boolean };
  limiter?: { take(): boolean }; freeLimits?: Partial<Limits>;
  req?: Request; llm?: ReturnType<typeof fakeLlm>["llm"];
} = {}) {
  const form = await (opts.req ?? upload({ tender: "tender.pdf" })).formData();
  if (opts.code !== undefined) form.append("accessCode", opts.code);
  const headers = opts.ip ? { "x-real-ip": opts.ip } : undefined;
  const req = new Request("http://localhost/api/review", { method: "POST", body: form, headers });
  const fake = fakeLlm();
  const res = await handleReview(req, {
    llm: opts.llm ?? fake.llm, limiter: opts.limiter ?? hourlyLimiter(100), free: opts.free ?? caps(),
    access: opts.access ?? open, freeLimits: opts.freeLimits,
  });
  return { status: res.status, body: await res.json(), calls: fake.calls };
}

describe("free checks (access code switched off)", () => {
  it("runs a check without a code", async () => {
    const r = await check({ ip: "1.1.1.1" });
    expect(r.status).toBe(200);
    expect(r.calls.length).toBeGreaterThan(0);
  });

  it("caps each visitor per day, before any Claude call, and other visitors still get theirs", async () => {
    const free = caps(1);
    expect((await check({ ip: "1.1.1.1", free })).status).toBe(200);
    const again = await check({ ip: "1.1.1.1", free });
    expect(again.status).toBe(429);
    expect(again.body.error).toMatch(/free checks for today/);
    expect(again.calls).toHaveLength(0);
    expect((await check({ ip: "2.2.2.2", free })).status).toBe(200);
  });

  it("caps free checks for the whole app per day", async () => {
    const free = caps(5, 1);
    expect((await check({ ip: "1.1.1.1", free })).status).toBe(200);
    const r = await check({ ip: "2.2.2.2", free });
    expect(r.status).toBe(429);
    expect(r.body.error).toMatch(/free checks for today are used up/);
    expect(r.calls).toHaveLength(0);
  });

  it("the right code lifts the free caps and limits", async () => {
    const r = await check({ ip: "1.1.1.1", code: "open-sesame-42", free: caps(0, 0), freeLimits: { maxTenderPages: 0 } });
    expect(r.status).toBe(200);
  });

  it("a wrong code is refused, not quietly turned into a free check", async () => {
    const r = await check({ ip: "1.1.1.1", code: "guess" });
    expect(r.status).toBe(401);
    expect(r.body.error).toMatch(/Leave the field empty for a free check/);
    expect(r.calls).toHaveLength(0);
  });

  it("applies the free upload limits and says a code lifts them", async () => {
    const r = await check({ ip: "1.1.1.1", freeLimits: { maxTenderPages: 0 } });
    expect(r.status).toBe(413);
    expect(r.body.error).toMatch(/free check; an access code lifts it/);
    expect(r.calls).toHaveLength(0);
  });

  it("a rejected upload uses up no free check", async () => {
    const free = caps(1);
    const bad = uploadRaw([{ field: "tender", bytes: "PK\u0003\u0004 word file", name: "tender.pdf" }]);
    expect((await check({ ip: "1.1.1.1", free, req: bad })).status).toBe(415);
    expect((await check({ ip: "1.1.1.1", free })).status).toBe(200);
  });

  it("a refusal by the hourly cap uses up no free check", async () => {
    const free = caps(1);
    expect((await check({ ip: "1.1.1.1", free, limiter: hourlyLimiter(0) })).status).toBe(429);
    expect((await check({ ip: "1.1.1.1", free })).status).toBe(200);
  });

  it("locally, with no code set, keeps working without limits as before", async () => {
    const r = await check({ access: { code: undefined, production: false, required: false }, free: caps(0, 0) });
    expect(r.status).toBe(200);
  });

  it("free limits are smaller than the full ones", () => {
    expect(FREE_LIMITS.maxTenderPages).toBeLessThan(300);
    expect(FREE_LIMITS.maxBidPages).toBeLessThan(150);
    expect(FREE_LIMITS.maxBytes).toBeLessThan(25 * 1024 * 1024);
  });
});

describe("spend limit reached", () => {
  it("shows a clear message instead of a generic failure", async () => {
    const llm = async () => {
      throw new Error("400 {\"type\":\"error\",\"error\":{\"type\":\"invalid_request_error\",\"message\":\"You have reached your specified workspace API usage limits.\"}}");
    };
    const r = await check({ ip: "1.1.1.1", llm: llm as never });
    expect(r.status).toBe(503);
    expect(r.body.error).toBe(BUDGET_MESSAGE);
  });

  it("recognises the usage-limit and credit-balance errors only", () => {
    expect(isBudgetError(new Error("Your credit balance is too low to access the Anthropic API."))).toBe(true);
    expect(isBudgetError(new Error("You have reached your specified API usage limits."))).toBe(true);
    expect(isBudgetError(new Error("Overloaded"))).toBe(false);
    expect(isBudgetError("usage limit")).toBe(false);
  });
});

describe("limiters", () => {
  it("windowLimiter: allowed() looks without taking; takes expire after the window", () => {
    const l = windowLimiter(1, 1000);
    expect(l.allowed(0)).toBe(true);
    expect(l.allowed(0)).toBe(true);
    expect(l.take(0)).toBe(true);
    expect(l.allowed(500)).toBe(false);
    expect(l.take(500)).toBe(false);
    expect(l.take(1001)).toBe(true);
  });

  it("keyedLimiter: counts each key on its own", () => {
    const l = keyedLimiter(1, 1000);
    expect(l.take("a", 0)).toBe(true);
    expect(l.take("a", 10)).toBe(false);
    expect(l.allowed("b", 10)).toBe(true);
    expect(l.take("b", 10)).toBe(true);
    expect(l.take("a", 1001)).toBe(true);
  });
});
