import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { runCase } from "../lib/replay/pipeline";
import { JUDGE_MODEL, type CallJson } from "../lib/replay/llm";

const CASES = path.join(__dirname, "fixtures", "cases");

/** Fake Claude: canned replies per step, validated by the real schema. Records every prompt. */
function fakeLlm() {
  const calls: { model: string; system: string; user: string }[] = [];
  const llm: CallJson = async (opts) => {
    calls.push({ model: opts.model, system: opts.system, user: opts.user });
    let reply: unknown;
    if (opts.model === JUDGE_MODEL) reply = { matches: [{ issueId: "K-01", reqId: "R-002" }] };
    else if (opts.user.startsWith("Tender pages:")) reply = { requirements: [
      { text: "Bid validity of 120 days", category: "commercial", mandatory: true, sourcePage: 1, evidenceNeeded: "validity statement" },
      { text: "Public liability insurance of at least £10m", category: "eligibility", mandatory: true, sourcePage: 2, evidenceNeeded: "insurance amount" },
    ] };
    else reply = { findings: [
      { reqId: "R-001", status: "met", bidPage: 1, bidEvidence: "valid for 120 days", reason: "ok" },
      { reqId: "R-002", status: "non_compliant", bidPage: 1, bidEvidence: "£5m", reason: "below £10m" },
    ] };
    return opts.schema.parse(reply);
  };
  return { llm, calls };
}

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
