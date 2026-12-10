import { describe, expect, it } from "vitest";
import { handleReview } from "../lib/replay/review";
import { JUDGE_MODEL } from "../lib/replay/llm";
import { NOT_CHECKED } from "../lib/replay/check";
import { fakeLlm, upload } from "./helpers";

describe("POST /api/review (end-user upload, no login)", () => {
  it("tender only: returns the requirement checklist from the PDF, running extract only", async () => {
    const { llm, calls } = fakeLlm();
    const res = await handleReview(upload({ tender: "tender.pdf" }), { llm });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.tenderPages).toBe(2);
    expect(body.requirements.map((r: { id: string }) => r.id)).toEqual(["R-001", "R-002"]);
    expect(body.findings).toBeNull();
    expect(body).not.toHaveProperty("scorecard");
    expect(calls).toHaveLength(1);
    expect(calls[0].user).toContain("Bids must remain valid for 120 days.");
  });

  it("tender + draft bid: returns findings from the bid PDF, never runs the judge", async () => {
    const { llm, calls } = fakeLlm();
    const res = await handleReview(upload({ tender: "tender.pdf", bid: "bid.pdf" }), { llm });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.bidPages).toBe(1);
    expect(body.findings.map((f: { reqId: string; status: string }) => [f.reqId, f.status])).toEqual([["R-001", "met"], ["R-002", "non_compliant"]]);
    expect(calls).toHaveLength(2);
    expect(calls.some((c) => c.model === JUDGE_MODEL)).toBe(false);
    expect(calls[1].user).toContain("public liability insurance of 5m GBP");
  });

  it("reports a requirement the checker skipped as not checked, not as missing from the bid", async () => {
    const { llm } = fakeLlm({ skip: "R-002" });
    const body = await (await handleReview(upload({ tender: "tender.pdf", bid: "bid.pdf" }), { llm })).json();
    const r2 = body.findings.find((f: { reqId: string }) => f.reqId === "R-002");
    expect(r2.reason).toBe(NOT_CHECKED);
  });
});
