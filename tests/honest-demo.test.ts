import { cp, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isPlaceholderReview } from "../lib/replay/schemas";
import { replayEnabled } from "../lib/replay/run";
import { runCase } from "../lib/replay/pipeline";
import { FIXTURES, fakeLlm } from "./helpers";

const hr = (reviewer: string) => ({ reviewer, minutes: 20, caughtIssueIds: ["K-01"] });

describe("isPlaceholderReview", () => {
  it("treats no review as a placeholder", () => expect(isPlaceholderReview(null)).toBe(true));
  it("spots a placeholder reviewer, any case, leading space", () => {
    expect(isPlaceholderReview(hr("placeholder — replace with a real review"))).toBe(true);
    expect(isPlaceholderReview(hr("  Placeholder x"))).toBe(true);
  });
  it("accepts a real reviewer", () => expect(isPlaceholderReview(hr("Jo, bid manager"))).toBe(false));
});

describe("replayEnabled", () => {
  it("is off in production and on locally", () => {
    expect(replayEnabled(true)).toBe(false);
    expect(replayEnabled(false)).toBe(true);
  });
});

describe("runCase with a placeholder human review", () => {
  it("scores as if there were no human baseline", async () => {
    const casesDir = await mkdtemp(path.join(tmpdir(), "cases-"));
    await cp(path.join(FIXTURES, "cases", "mini"), path.join(casesDir, "mini"), { recursive: true });
    await writeFile(path.join(casesDir, "mini", "human_review.json"), JSON.stringify(hr("Placeholder — replace me")));
    const resultsDir = await mkdtemp(path.join(tmpdir(), "replay-"));
    const r = await runCase("mini", () => {}, { llm: fakeLlm().llm, casesDir, resultsDir });
    expect(r.scorecard.humanRecall).toBeNull();
    expect(r.scorecard.humanMissedAiCaught).toEqual([]);
  });
});
