import { describe, expect, it } from "vitest";
import { z } from "zod";
import { cacheKey } from "../lib/replay/llm";

describe("cacheKey", () => {
  const base = { model: "m", system: "s", user: "u" };
  it("changes when the output schema changes, so a schema edit is never served a stale reply", () => {
    const a = cacheKey({ ...base, schema: z.object({ status: z.string(), reason: z.string() }) });
    const b = cacheKey({ ...base, schema: z.object({ reason: z.string(), status: z.string() }) });
    expect(a).not.toBe(b);
  });
  it("is stable for identical requests", () => {
    const s = z.object({ x: z.string() });
    expect(cacheKey({ ...base, schema: s })).toBe(cacheKey({ ...base, schema: s }));
  });
});
