import { describe, expect, it } from "vitest";
import { headline, summarise } from "../lib/replay/summary";
import { NOT_CHECKED, type Finding, type Requirement } from "../lib/replay/schemas";

const req = (id: string, consequence: Requirement["consequence"]): Requirement =>
  ({ id, text: id, category: "eligibility", consequence, sourcePage: 1, evidenceNeeded: "" });
const fnd = (reqId: string, status: Finding["status"], reason = "r"): Finding =>
  ({ reqId, status, reason, bidPage: null, bidEvidence: "" });

const requirements = [req("R-1", "exclusion"), req("R-2", "exclusion"), req("R-3", "score_loss"),
  req("R-4", "exclusion"), req("R-5", "exclusion"), req("R-6", "score_loss")];
const findings = [
  fnd("R-1", "partial"), fnd("R-2", "non_compliant"), fnd("R-3", "missing"),
  fnd("R-4", "missing", NOT_CHECKED), fnd("R-5", "met"), fnd("R-6", "met"),
];

describe("summarise", () => {
  const s = summarise(requirements, findings);
  it("splits problems by consequence; not-checked and met are separate", () => {
    expect(s.exclusion.flatMap((g) => g.findings.map((f) => f.reqId))).toEqual(["R-2", "R-1"]); // non_compliant before partial
    expect(s.points.flatMap((g) => g.findings.map((f) => f.reqId))).toEqual(["R-3"]);
    expect(s.notChecked.map((f) => f.reqId)).toEqual(["R-4"]);
    expect(s.met.map((f) => f.reqId)).toEqual(["R-5", "R-6"]);
  });
  it("treats an unknown requirement id as exclusion", () => {
    expect(summarise([], [fnd("R-9", "missing")]).exclusion.length).toBe(1);
  });
});

describe("summarise with groups", () => {
  const reqs = [req("R-1", "exclusion"), req("R-2", "exclusion"), req("R-3", "exclusion"), req("R-4", "score_loss"), req("R-5", "score_loss")];
  const fs = [fnd("R-1", "partial"), fnd("R-2", "missing"), fnd("R-3", "non_compliant"), fnd("R-4", "missing"), fnd("R-5", "partial")];

  it("counts issues, not rows: two exclusion problems fixed together are one", () => {
    const s = summarise(reqs.slice(0, 3), fs.slice(0, 3), [{ title: "Turnover", reqIds: ["R-1", "R-2"] }, { title: "Insurance", reqIds: ["R-3"] }]);
    expect(s.exclusion.map((g) => [g.title, g.findings.map((f) => f.reqId)])).toEqual([
      ["Insurance", ["R-3"]], // non_compliant ranks first
      ["Turnover", ["R-2", "R-1"]],
    ]);
    expect(headline(s)).toBe("2 could exclude you · 0 cost points");
  });

  it("lists a group mixing exclusion and points under exclusion only, counted once", () => {
    const s = summarise(reqs, fs, [{ title: "Mixed", reqIds: ["R-1", "R-4"] }]);
    expect(s.exclusion.map((g) => g.title)).toContain("Mixed");
    expect(s.points.map((g) => g.findings.map((f) => f.reqId))).toEqual([["R-5"]]);
    expect(headline(s)).toBe("3 could exclude you · 1 cost points");
  });

  it("never hides a problem the groups leave out, and ignores met ids in groups", () => {
    const s = summarise(reqs, [...fs, fnd("R-6", "met")], [{ title: "A", reqIds: ["R-1", "R-6"] }]);
    expect(s.exclusion.flatMap((g) => g.findings.map((f) => f.reqId)).sort()).toEqual(["R-1", "R-2", "R-3"]);
    expect(s.met.map((f) => f.reqId)).toEqual(["R-6"]);
  });

  it("with no groups, one group per problem titled with the requirement text, same counts as before", () => {
    const s = summarise(requirements, findings, null);
    expect(s.exclusion.map((g) => g.title)).toEqual(["R-2", "R-1"]);
    expect(headline(s)).toBe("2 could exclude you · 1 cost points");
  });
});

describe("headline", () => {
  it("uses the exact copy", () => {
    expect(headline(summarise(requirements, findings))).toBe("2 could exclude you · 1 cost points");
    expect(headline(summarise(requirements, [fnd("R-5", "met"), fnd("R-4", "missing", NOT_CHECKED)])))
      .toBe("No problems found in your bid");
  });
});
