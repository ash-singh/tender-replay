import { describe, expect, it } from "vitest";
import { computeScore } from "../lib/replay/score";
import { NOT_CHECKED } from "../lib/replay/check";
import type { AnswerKey, Finding } from "../lib/replay/schemas";

const f = (reqId: string, status: Finding["status"]): Finding => ({ reqId, status, bidPage: null, bidEvidence: "", reason: "" });
const key: AnswerKey = { caseId: "t", issues: ["K-01", "K-02", "K-03", "K-04"].map((id) => ({ id, description: id, tenderPage: 1, severity: "exclusion" as const })) };

describe("computeScore", () => {
  it("counts TP/FP/FN and ratios", () => {
    const findings = [f("R-1", "missing"), f("R-2", "non_compliant"), f("R-3", "partial"), f("R-4", "met")];
    const s = computeScore({ findings, key, matches: [{ issueId: "K-01", reqId: "R-1" }, { issueId: "K-02", reqId: "R-2" }],
      human: { reviewer: "x", minutes: 20, caughtIssueIds: ["K-01"] }, pages: 40, aiMinutes: 2 });
    expect([s.tp, s.fp, s.fn]).toEqual([2, 1, 2]);
    expect(s.precision).toBeCloseTo(2 / 3);
    expect(s.recall).toBe(0.5);
    expect(s.missed).toEqual(["K-03", "K-04"]);
    expect(s.falseAlarms).toEqual(["R-3"]);
    expect(s.humanMissedAiCaught).toEqual(["K-02"]);
    expect(s.humanRecall).toBe(0.25);
    expect(s.manualHours).toBe(2);
  });
  it("several flags on one issue count once, not as false alarms", () => {
    const findings = [f("R-1", "missing"), f("R-2", "missing")];
    const s = computeScore({ findings, key, matches: [{ issueId: "K-01", reqId: "R-1" }, { issueId: "K-01", reqId: "R-2" }], human: null, pages: 0, aiMinutes: 0 });
    expect([s.tp, s.fp, s.fn]).toEqual([1, 0, 3]);
    expect(s.precision).toBe(1);
  });
  it("handles zero flags", () => {
    const s = computeScore({ findings: [f("R-1", "met")], key, matches: [], human: null, pages: 0, aiMinutes: 0 });
    expect([s.precision, s.recall, s.f1]).toEqual([0, 0, 0]);
    expect(s.humanRecall).toBeNull();
  });
  it("does not count a requirement the checker skipped as a false alarm", () => {
    const skipped: Finding = { ...f("R-9", "missing"), reason: NOT_CHECKED };
    const s = computeScore({ findings: [skipped], key, matches: [], human: null, pages: 0, aiMinutes: 0 });
    expect(s.falseAlarms).toEqual([]);
    expect(s.fp).toBe(0);
  });
  it("does not count a finding on an unreadable page as a false alarm", () => {
    const s = computeScore({ findings: [f("R-8", "unverifiable")], key, matches: [], human: null, pages: 0, aiMinutes: 0 });
    expect(s.falseAlarms).toEqual([]);
  });
});
