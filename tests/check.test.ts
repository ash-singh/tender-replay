import { describe, expect, it } from "vitest";
import { guardUnverifiable } from "../lib/replay/check";
import { CANNOT_CHECK, type Finding } from "../lib/replay/schemas";

const unverifiable: Finding = { reqId: "R-1", status: "unverifiable", bidPage: null, bidEvidence: "", reason: "Score threshold unknown" };
const missing: Finding = { reqId: "R-2", status: "missing", bidPage: null, bidEvidence: "", reason: "No IPR declaration" };

describe("Cannot verify only for unreadable pages", () => {
  it("relabels unverifiable as cannot-be-checked when every bid page was read", () => {
    const out = guardUnverifiable([unverifiable, missing], [{ n: 1, text: "[OCR page 1]\nDeclaration [signature present]" }]);
    expect(out[0].reason).toBe(`${CANNOT_CHECK}: Score threshold unknown`);
    expect(out[0].status).toBe("unverifiable");
    expect(out[1]).toEqual(missing);
  });
  it("keeps it when a bid page could not be read", () => {
    const out = guardUnverifiable([unverifiable], [{ n: 4, text: "[OCR page 4]\n[page illegible]" }]);
    expect(out[0]).toEqual(unverifiable);
  });
});