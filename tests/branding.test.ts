import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const APP = path.join(__dirname, "..", "app");
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : /\.(tsx?|css)$/.test(e.name) ? [path.join(dir, e.name)] : []);

describe("product name", () => {
  it('no file under app/ says "Tender Replay": the product is Bid Expert', () => {
    const hits = files(APP).filter((f) => /tender replay/i.test(readFileSync(f, "utf8"))).map((f) => path.relative(APP, f));
    expect(hits).toEqual([]);
  });
  it("each page has its own title", () => {
    const read = (p: string) => readFileSync(path.join(APP, p), "utf8");
    expect(read("layout.tsx")).toContain('default: "Bid Expert", template: "%s · Bid Expert"');
    expect(read("review/layout.tsx")).toContain('title: "Check your bid"');
    expect(read("case/[id]/page.tsx")).toContain('title: "How accurate the AI was"');
  });
  it("results show the verdict, not a second count line under it", () => {
    const page = readFileSync(path.join(APP, "review/ReviewForm.tsx"), "utf8");
    expect(page).not.toContain("{headline(summary)}");
    expect(page).toContain("{title} ({summary[key].length})");
  });
});
