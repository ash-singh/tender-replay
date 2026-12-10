import { describe, expect, it } from "vitest";
import { fixGroups, groupProblems } from "../lib/replay/group";
import { FAST_MODEL, type CallJson } from "../lib/replay/llm";
import { NOT_CHECKED, type Finding, type Requirement } from "../lib/replay/schemas";
import { fakeLlm } from "./helpers";

const t = (id: string) => `title ${id}`;
const req = (id: string): Requirement =>
  ({ id, text: `text ${id}`, category: "eligibility", consequence: "exclusion", sourcePage: 3, evidenceNeeded: "" });
const fnd = (reqId: string, status: Finding["status"], reason = `why ${reqId}`): Finding =>
  ({ reqId, status, reason, bidPage: null, bidEvidence: "" });

describe("fixGroups", () => {
  it("keeps the model's groups and adds a left-out problem as its own group", () => {
    expect(fixGroups(["R-1", "R-2", "R-3"], [{ title: "Turnover", reqIds: ["R-1", "R-3"] }], t)).toEqual([
      { title: "Turnover", reqIds: ["R-1", "R-3"] },
      { title: "title R-2", reqIds: ["R-2"] },
    ]);
  });
  it("drops unknown or met ids, so they never show as problems", () => {
    expect(fixGroups(["R-1"], [{ title: "A", reqIds: ["R-1", "R-9"] }], t)).toEqual([{ title: "A", reqIds: ["R-1"] }]);
  });
  it("keeps an id given in two groups in the first only", () => {
    expect(fixGroups(["R-1", "R-2"], [{ title: "A", reqIds: ["R-1"] }, { title: "B", reqIds: ["R-1", "R-2"] }], t))
      .toEqual([{ title: "A", reqIds: ["R-1"] }, { title: "B", reqIds: ["R-2"] }]);
  });
  it("drops groups left empty", () => {
    expect(fixGroups(["R-1"], [{ title: "A", reqIds: ["R-9"] }, { title: "B", reqIds: ["R-1"] }], t))
      .toEqual([{ title: "B", reqIds: ["R-1"] }]);
  });
});

describe("groupProblems", () => {
  const requirements = [req("R-001"), req("R-002"), req("R-003"), req("R-004")];
  const findings = [fnd("R-001", "non_compliant"), fnd("R-002", "missing"), fnd("R-003", "met"), fnd("R-004", "missing", NOT_CHECKED)];

  it("makes no call with fewer than 2 problems", async () => {
    const { llm, calls } = fakeLlm();
    const out = await groupProblems(requirements, [fnd("R-001", "missing"), fnd("R-003", "met")], llm);
    expect(calls).toHaveLength(0);
    expect(out).toEqual([{ title: "text R-001", reqIds: ["R-001"] }]);
  });

  it("asks the fast model with only the problems, and returns its grouping", async () => {
    const { llm, calls } = fakeLlm();
    const out = await groupProblems(requirements, findings, llm);
    expect(calls).toHaveLength(1);
    expect(calls[0].model).toBe(FAST_MODEL);
    expect(calls[0].user.startsWith("Problems:")).toBe(true);
    expect(calls[0].user).toContain("text R-001");
    expect(calls[0].user).toContain("why R-002");
    expect(calls[0].user).not.toContain("R-003"); // met
    expect(calls[0].user).not.toContain("R-004"); // not checked
    expect(out).toEqual([{ title: "One issue", reqIds: ["R-001", "R-002"] }]);
  });

  it("falls back to one group per problem when the call fails", async () => {
    const llm: CallJson = async () => { throw new Error("boom"); };
    expect(await groupProblems(requirements, findings, llm)).toEqual([
      { title: "text R-001", reqIds: ["R-001"] },
      { title: "text R-002", reqIds: ["R-002"] },
    ]);
  });
});
