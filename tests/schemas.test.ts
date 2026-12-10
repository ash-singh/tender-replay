import { describe, expect, it } from "vitest";
import { Finding } from "../lib/replay/schemas";

describe("Finding schema", () => {
  // Structured output is generated in field order: the verdict must come after the evidence and reasoning,
  // or the model commits to a status before it has reasoned (seen live: "met" with reason "This is not met").
  it("asks for evidence and reason before status", () => {
    const keys = Object.keys(Finding.shape);
    expect(keys.indexOf("bidEvidence")).toBeLessThan(keys.indexOf("status"));
    expect(keys.indexOf("reason")).toBeLessThan(keys.indexOf("status"));
  });
});
