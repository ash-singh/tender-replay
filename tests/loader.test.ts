import { describe, expect, it } from "vitest";
import { loaderMessage } from "../app/review/loaderMessage";

describe("loaderMessage", () => {
  it("starts by reading the tender", () => expect(loaderMessage(0, true)).toBe("Reading the tender…"));
  it("checks the bid only when there is one", () => {
    expect(loaderMessage(25, true)).toBe("Checking your bid against each one…");
    for (let s = 0; s < 400; s += 5) expect(loaderMessage(s, false)).not.toMatch(/bid/);
  });
  it("holds the last message on very long checks", () => {
    expect(loaderMessage(90, true)).toBe("Big tender, still working…");
    expect(loaderMessage(600, false)).toBe("Big tender, still working…");
  });
  it("never goes back to an earlier message", () => {
    for (const hasBid of [true, false]) {
      const seq = Array.from({ length: 200 }, (_, s) => loaderMessage(s, hasBid));
      const order = [...new Set(seq)];
      seq.forEach((m, i) => {
        if (i) expect(order.indexOf(m)).toBeGreaterThanOrEqual(order.indexOf(seq[i - 1]));
      });
    }
  });
});
