import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { analyticsToken, legalContact, PROTOTYPE_LABEL } from "../lib/site/legal";
import { handleReview } from "../lib/replay/review";
import { fakeLlm, upload } from "./helpers";

const read = (p: string) => readFileSync(path.join(__dirname, "..", "app", p), "utf8");

describe("Impressum contact", () => {
  it("shows clear placeholders when the env is unset, so no personal data sits in the repo", () => {
    const c = legalContact({});
    expect(c.complete).toBe(false);
    expect(c.name).toContain("IMPRESSUM_NAME");
    expect(c.address).toEqual(["[Postal address: set IMPRESSUM_ADDRESS]"]);
    expect(c.email).toContain("IMPRESSUM_EMAIL");
  });
  it("reads name, address lines and email from the env", () => {
    const c = legalContact({ IMPRESSUM_NAME: "Erika Muster", IMPRESSUM_ADDRESS: "Musterstr. 1 | 80331 München", IMPRESSUM_EMAIL: "hi@example.com" });
    expect(c).toEqual({ name: "Erika Muster", address: ["Musterstr. 1", "80331 München"], email: "hi@example.com", complete: true });
  });
});

describe("analytics", () => {
  it("is off without a token and ignores a token that could break out of the attribute", () => {
    expect(analyticsToken({})).toBeNull();
    expect(analyticsToken({ CF_WEB_ANALYTICS_TOKEN: 'abc"}' })).toBeNull();
    expect(analyticsToken({ CF_WEB_ANALYTICS_TOKEN: " abc123 " })).toBe("abc123");
  });
  it("loads the Cloudflare beacon only when a token is set", () => {
    expect(read("layout.tsx")).toMatch(/\{token && \(\s*<Script[^>]*static\.cloudflareinsights\.com\/beacon\.min\.js/);
  });
});

describe("site chrome", () => {
  const layout = read("layout.tsx");
  it("labels the site as the Impact Lab prototype", () => {
    expect(layout).toContain("{PROTOTYPE_LABEL}");
    expect(PROTOTYPE_LABEL).toContain("2nd place");
  });
  it("links the Impressum and the privacy page from the footer", () => {
    expect(layout).toContain('href="/impressum"');
    expect(layout).toContain('href="/datenschutz"');
  });
});

describe("check log line", () => {
  it("logs one line per check with numbers only, never file names or text", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { llm } = fakeLlm();
    await handleReview(upload({ tender: "tender.pdf", bid: "bid.pdf" }), { llm });
    const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('"event":"check"'));
    log.mockRestore();
    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]);
    expect(Object.keys(entry).sort()).toEqual(["bidPages", "event", "findings", "ms", "requirements", "tenderPages", "tier"]);
    expect(lines[0]).not.toContain(".pdf");
  });
});
