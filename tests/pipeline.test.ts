import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCase } from "../lib/replay/pipeline";
import { JUDGE_MODEL } from "../lib/replay/llm";
import { FIXTURES, fakeLlm } from "./helpers";

const CASES = path.join(FIXTURES, "cases");

describe("runCase (offline, fake Claude)", () => {
  it("writes a scored result for the case", async () => {
    const resultsDir = await mkdtemp(path.join(tmpdir(), "replay-"));
    const { llm } = fakeLlm();
    const r = await runCase("mini", () => {}, { llm, casesDir: CASES, resultsDir });
    expect(r.requirements.map((q) => q.id)).toEqual(["R-001", "R-002"]);
    expect([r.scorecard.tp, r.scorecard.fp, r.scorecard.fn]).toEqual([1, 0, 0]);
    const saved = JSON.parse(await readFile(path.join(resultsDir, "mini.json"), "utf8"));
    expect(saved.scorecard.recall).toBe(1);
  });

  it("never shows the answer key to extract or check", async () => {
    const resultsDir = await mkdtemp(path.join(tmpdir(), "replay-"));
    const { llm, calls } = fakeLlm();
    await runCase("mini", () => {}, { llm, casesDir: CASES, resultsDir });
    const blind = calls.filter((c) => c.model !== JUDGE_MODEL);
    expect(blind.length).toBe(2);
    for (const c of blind) expect(c.system + c.user).not.toMatch(/K-01|SECRET-KEY-TEXT/);
  });
});
