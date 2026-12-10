import { describe, expect, it } from "vitest";
import { headline, summarise, verdict } from "../lib/replay/summary";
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
    expect(headline(s)).toBe("2 could exclude you · 0 could cost you points");
  });

  it("lists a group mixing exclusion and points under exclusion only, counted once", () => {
    const s = summarise(reqs, fs, [{ title: "Mixed", reqIds: ["R-1", "R-4"] }]);
    expect(s.exclusion.map((g) => g.title)).toContain("Mixed");
    expect(s.points.map((g) => g.findings.map((f) => f.reqId))).toEqual([["R-5"]]);
    expect(headline(s)).toBe("3 could exclude you · 1 could cost you points");
  });

  it("never hides a problem the groups leave out, and ignores met ids in groups", () => {
    const s = summarise(reqs, [...fs, fnd("R-6", "met")], [{ title: "A", reqIds: ["R-1", "R-6"] }]);
    expect(s.exclusion.flatMap((g) => g.findings.map((f) => f.reqId)).sort()).toEqual(["R-1", "R-2", "R-3"]);
    expect(s.met.map((f) => f.reqId)).toEqual(["R-6"]);
  });

  it("with no groups, one group per problem titled with the requirement text, same counts as before", () => {
    const s = summarise(requirements, findings, null);
    expect(s.exclusion.map((g) => g.title)).toEqual(["R-2", "R-1"]);
    expect(headline(s)).toBe("2 could exclude you · 1 could cost you points");
  });
});

describe("headline", () => {
  it("uses the exact copy", () => {
    expect(headline(summarise(requirements, findings))).toBe("2 could exclude you · 1 could cost you points");
    expect(headline(summarise(requirements, [fnd("R-5", "met"), fnd("R-4", "missing", NOT_CHECKED)])))
      .toBe("No problems found in your bid");
  });
});

describe("verdict", () => {
  const many = (n: number, status: Finding["status"], c: Requirement["consequence"] = "exclusion", reason = "r") =>
    Array.from({ length: n }, (_, i) => ({ q: req(`V-${status}-${c}-${i}`, c), f: fnd(`V-${status}-${c}-${i}`, status, reason) }));
  const v = (...parts: { q: Requirement; f: Finding }[][]) => {
    const all = parts.flat();
    return verdict(summarise(all.map((x) => x.q), all.map((x) => x.f)));
  };

  it("red with any could-exclude issue, readiness capped at 49", () => {
    expect(v(many(1, "non_compliant"), many(27, "met")))
      .toEqual({ tone: "red", title: "Not ready: fix 1 issue that could exclude you", caution: true, readiness: 49 });
    expect(v(many(2, "missing"), many(3, "met")).title).toBe("Not ready: fix 2 issues that could exclude you");
  });
  it("amber when only points are at stake; partial counts half", () => {
    expect(v(many(1, "partial", "score_loss"), many(3, "met")))
      .toEqual({ tone: "amber", title: "Ready to submit, but you could win more points (1 fix)", caution: true, readiness: 88 });
    expect(v(many(4, "partial", "score_loss"))).toMatchObject({ title: "Ready to submit, but you could win more points (4 fixes)", readiness: 50 });
  });
  it("never green while something was not checked", () => {
    expect(v(many(3, "met"), many(2, "missing", "exclusion", NOT_CHECKED)))
      .toEqual({ tone: "amber", title: "Nearly ready: 2 requirements not checked", caution: true, readiness: 100 });
    expect(v(many(1, "missing", "exclusion", NOT_CHECKED)))
      .toEqual({ tone: "amber", title: "Nearly ready: 1 requirement not checked", caution: true, readiness: null });
  });
  it("green when everything checked is met", () => {
    expect(v(many(5, "met"))).toEqual({ tone: "green", title: "Ready to submit", caution: false, readiness: 100 });
  });
});

describe("unreadable pages", () => {
  it("puts unverifiable findings in their own list, never among problems or groups", () => {
    const s = summarise(requirements, [fnd("R-1", "unverifiable"), fnd("R-2", "missing")], [{ title: "Both", reqIds: ["R-1", "R-2"] }]);
    expect(s.unverifiable.map((f) => f.reqId)).toEqual(["R-1"]);
    expect(s.exclusion.map((g) => g.findings.map((f) => f.reqId))).toEqual([["R-2"]]);
    expect(headline(s)).toBe("1 could exclude you · 0 could cost you points · 1 could not be verified");
  });
  it("puts what cannot be checked from the bid with not checked, not with unreadable pages", () => {
    const s = summarise(requirements, [fnd("R-1", "unverifiable", `${CANNOT_CHECK}: submitted via the portal`)]);
    expect(s.notChecked.map((f) => f.reqId)).toEqual(["R-1"]);
    expect(s.unverifiable).toEqual([]);
  });
  it("is never green while a page could not be read, and unreadable pages do not lower readiness", () => {
    const s = summarise([req("R-1", "exclusion"), req("R-2", "exclusion")], [fnd("R-1", "met"), fnd("R-2", "unverifiable")]);
    expect(verdict(s)).toEqual({ tone: "amber", title: "Nearly ready: 1 requirement could not be verified (unreadable page)", caution: true, readiness: 100 });
  });
});
