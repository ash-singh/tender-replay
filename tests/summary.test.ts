import { describe, expect, it } from "vitest";
import { countCauses, headline, summarise } from "../lib/replay/summary";
import { CANNOT_CHECK, NOT_CHECKED, type Finding, type Requirement } from "../lib/replay/schemas";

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
    expect(s.exclusion.map((f) => f.reqId)).toEqual(["R-2", "R-1"]); // non_compliant before partial
    expect(s.points.map((f) => f.reqId)).toEqual(["R-3"]);
    expect(s.notChecked.map((f) => f.reqId)).toEqual(["R-4"]);
    expect(s.met.map((f) => f.reqId)).toEqual(["R-5", "R-6"]);
  });
  it("treats an unknown requirement id as exclusion", () => {
    expect(summarise([], [fnd("R-9", "missing")]).exclusion.length).toBe(1);
  });
});

describe("unreadable pages", () => {
  it("puts unverifiable findings in their own group, never among problems", () => {
    const s = summarise(requirements, [fnd("R-1", "unverifiable"), fnd("R-2", "missing")]);
    expect(s.unverifiable.map((f) => f.reqId)).toEqual(["R-1"]);
    expect(s.exclusion.map((f) => f.reqId)).toEqual(["R-2"]);
    expect(headline(s)).toBe("1 could exclude you · 0 cost points · 1 could not be verified");
  });
});

describe("headline", () => {
  it("uses the exact copy", () => {
    expect(headline(summarise(requirements, findings))).toBe("2 could exclude you · 1 cost points");
    expect(headline(summarise(requirements, [fnd("R-5", "met"), fnd("R-4", "missing", NOT_CHECKED)])))
      .toBe("No problems found in your bid");
  });
});

describe("root causes", () => {
  const groups = [{ cause: "Signatory not covered by the power of attorney", reqIds: ["R-1", "R-2"] }];
  it("counts findings that share a cause once", () => {
    expect(countCauses([fnd("R-1", "missing"), fnd("R-2", "missing"), fnd("R-3", "missing")], groups)).toBe(2);
  });
  it("leads the headline with problems to fix when there are groups", () => {
    expect(headline(summarise(requirements, findings), groups))
      .toBe("2 problems to fix, affecting 3 requirements (2 could exclude you · 1 cost points)");
  });
  it("puts what cannot be checked from the bid with not checked, not with unreadable pages", () => {
    const s = summarise(requirements, [fnd("R-1", "unverifiable", `${CANNOT_CHECK}: submitted via the portal`)]);
    expect(s.notChecked.map((f) => f.reqId)).toEqual(["R-1"]);
    expect(s.unverifiable).toEqual([]);
  });
});