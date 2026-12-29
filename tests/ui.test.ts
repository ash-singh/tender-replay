import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(path.join(__dirname, "..", "app", p), "utf8");

describe("bid check form", () => {
  const page = read("review/ReviewForm.tsx");
  it("asks for the access code when the server requires one, and offers it as optional with the free limits otherwise", () => {
    expect(read("review/page.tsx")).toMatch(/codeRequired=\{accessCodeRequired\(/);
    expect(page).toContain('codeRequired ? "Access code" : "Access code (optional)"');
    expect(page).toMatch(/codeRequired \? "Ask the Bid Expert team for the code\." : FREE_NOTE/);
    expect(page).toMatch(/FREE_LIMITS\.perVisitorPerDay/);
  });
  it("never puts the access code in the URL, even before the page's script has loaded", () => {
    // A form with no method submits as GET, so a click before hydration put ?accessCode=… in the URL.
    expect(page).toMatch(/<form[^>]*method="post"/);
    expect(page).toMatch(/<form[^>]*encType="multipart\/form-data"/);
  });
  it("keeps the Check button off until the page is ready", () => {
    expect(page).toContain("disabled={busy || !ready}");
  });
  it("shows how long the check has been running", () => {
    expect(read("review/CheckLoader.tsx")).toContain("{elapsed}s");
  });
});

describe("check loader", () => {
  const form = read("review/ReviewForm.tsx");
  const loader = read("review/CheckLoader.tsx");
  const css = read("globals.css");
  it("shows only while the check runs", () => {
    expect(form).toMatch(/\{busy && <CheckLoader elapsed=\{elapsed\} hasBid=\{hasBid\} \/>\}/);
  });
  it("announces the message but not the ticking seconds", () => {
    expect(loader).toMatch(/aria-live="polite"[^>]*>\{message\}</);
    expect(loader).toContain("{elapsed}s");
    expect(loader.match(/aria-live/g)).toHaveLength(1);
  });
  it("frames the messages as what the check does, not a live step", () => {
    expect(loader).toMatch(/What we do:<\/p>\s*<p role="status"/);
  });
  it("uses the hero magnifier as decoration", () => {
    expect(loader).toMatch(/src="\/visuals\/hero-magnifier.png" alt=""/);
  });
  it("glides the start page magnifier on desktop only, and never for people who reduce motion", () => {
    expect(css).toMatch(/@media \(min-width: 768px\) and \(prefers-reduced-motion: no-preference\) \{\s*\.hero-magnifier \{\s*animation: hero-glide/);
    expect(css).toMatch(/@keyframes hero-glide/);
  });
  it("stops moving for people who reduce motion", () => {
    expect(css).toMatch(/\.check-loader-glass\s*\{\s*animation: none/);
    expect(css).toMatch(/\.check-loader-line\s*\{\s*animation: none/);
  });
  it("starts a second check from zero, never flashing the last check's message", () => {
    // Resetting the clock in an effect paints one frame with the old elapsed time first.
    expect(form).toMatch(/setBusy\(true\); setElapsed\(0\);/);
  });
  it("has no percentage bar", () => {
    expect(loader).not.toMatch(/%|progress/i);
  });
});

describe("trust badges", () => {
  it("claim 'Access by code only' only when the access code is on", () => {
    expect(read("TrustBadges.tsx")).toMatch(/codeRequired/);
    expect(read("page.tsx")).toMatch(/<TrustBadges[^>]*codeRequired=\{accessCodeRequired\(\)\}/);
    expect(read("review/ReviewForm.tsx")).toMatch(/<TrustBadges[^>]*codeRequired=\{codeRequired\}/);
  });
});

describe("results", () => {
  const page = read("review/ReviewForm.tsx");
  it("folds away what needs no action: met requirements and the full requirement list", () => {
    expect(page).toContain("<details");
    expect(page).toMatch(/collapsed: true/);
  });
});

describe("home", () => {
  const home = read("page.tsx");
  it("leads with checking your bid, not the old replay pitch", () => {
    expect(home).not.toMatch(/blind over a finished tender/i);
    expect(home).toContain("Check your bid");
    expect(read("layout.tsx")).not.toMatch(/Blind AI replay/i);
  });
});

describe("styles", () => {
  it("uses the Geist font the layout loads, not Arial", () => {
    expect(read("globals.css")).not.toMatch(/Arial/);
  });
});

describe("fonts", () => {
  it("sets the font variables on <html>, where design-tokens.css reads them", () => {
    // design-tokens.css defines --ds-font-sans in :root from var(--font-geist-sans). If the variable is only on <body>,
    // it is undefined at :root, every font: shorthand that uses it is invalid, and headings fall back to the base size.
    expect(read("layout.tsx")).toMatch(/<html[^>]*className=\{`\$\{geistSans\.variable\}/);
    expect(read("layout.tsx")).not.toMatch(/<body[^>]*geistSans\.variable/);
  });
});
