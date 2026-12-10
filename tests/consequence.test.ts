import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normaliseRequirement, Requirement } from "../lib/replay/schemas";
import { loadResult } from "../lib/replay/cases";
import { RESULTS_DIR } from "../lib/replay/pipeline";
import { extractRequirements } from "../lib/replay/extract";
import { checkBid } from "../lib/replay/check";
import { fakeLlm } from "./helpers";

const base = { id: "R-001", text: "Insurance £10m", category: "eligibility", sourcePage: 2, evidenceNeeded: "amount" };

describe("Requirement.consequence", () => {
  it("is required", () => {
    expect(Requirement.parse({ ...base, consequence: "exclusion" }).consequence).toBe("exclusion");
    expect(() => Requirement.parse(base)).toThrow();
    expect(() => Requirement.parse({ ...base, mandatory: false })).toThrow();
  });
});

describe("normaliseRequirement (old stored results)", () => {
  it("maps mandatory to a consequence and drops it", () => {
    const r = normaliseRequirement({ ...base, mandatory: true });
    expect(r.consequence).toBe("exclusion");
    expect(r).not.toHaveProperty("mandatory");
    expect(normaliseRequirement({ ...base, mandatory: false }).consequence).toBe("score_loss");
  });
  it("defaults to exclusion, never silently to points", () => {
    expect(normaliseRequirement(base).consequence).toBe("exclusion");
  });
  it("keeps a consequence that is already there", () => {
    expect(normaliseRequirement({ ...base, mandatory: true, consequence: "score_loss" }).consequence).toBe("score_loss");
  });
});

describe("loadResult on the stored demo", () => {
  it("gives every requirement a consequence and leaves the scorecard untouched", async () => {
    const raw = JSON.parse(readFileSync(path.join(RESULTS_DIR, "demo-grounds-maintenance.json"), "utf8"));
    const r = (await loadResult("demo-grounds-maintenance"))!;
    expect(r.requirements.length).toBe(raw.requirements.length);
    for (const q of r.requirements) expect(["exclusion", "score_loss"]).toContain(q.consequence);
    expect(r.scorecard).toEqual(raw.scorecard);
  });
});

describe("prompts", () => {
  it("extraction asks for a consequence and defaults to exclusion", async () => {
    const { llm, calls } = fakeLlm();
    await extractRequirements([{ n: 1, text: "x" }], llm);
    expect(calls[0].system).toContain("If the tender states no consequence, use exclusion");
  });
  it("does not treat \"must\" as an exclusion cue, and scored questions are points", async () => {
    const { llm, calls } = fakeLlm();
    await extractRequirements([{ n: 1, text: "x" }], llm);
    expect(calls[0].system).not.toMatch(/"must"/);
    expect(calls[0].system).toContain("A requirement that belongs to a scored or weighted question is score_loss, however it is worded");
  });
  it("checker never leaks field names into reasons", async () => {
    const { llm, calls } = fakeLlm();
    await checkBid([{ ...base, category: "eligibility", consequence: "exclusion" }], [{ n: 1, text: "x" }], llm);
    expect(calls[0].system).not.toMatch(/mandatory field/i);
    expect(calls[0].system).toContain("never mention field names");
  });
});
