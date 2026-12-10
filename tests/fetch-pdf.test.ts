import { describe, expect, it } from "vitest";
import { fetchPdf, isPublicIp, LinkError, type FetchDeps } from "../lib/replay/fetch-pdf";

const PDF = new TextEncoder().encode("%PDF-1.4 fake");

/** Fake network. `hosts` maps hostname → addresses; `routes` maps URL → response factory. Records every URL fetched. */
function net(routes: Record<string, () => Response>, hosts: Record<string, string[]> = {}) {
  const seen: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input);
    seen.push(url);
    const r = routes[url];
    if (!r) throw new Error(`unexpected fetch ${url}`);
    return r();
  }) as typeof fetch;
  const lookup = async (host: string) => hosts[host] ?? ["93.184.216.34"];
  return { deps: { fetchImpl, lookup } satisfies FetchDeps, seen };
}

const pdfOk = () => new Response(PDF, { status: 200 });
const redirect = (to: string) => () => new Response(null, { status: 302, headers: { location: to } });

async function refused(url: string, deps: FetchDeps, status = 400): Promise<string> {
  const err = await fetchPdf(url, deps).then(() => null, (e) => e);
  expect(err).toBeInstanceOf(LinkError);
  expect(err.status).toBe(status);
  return err.message;
}

describe("tender link address safety", () => {
  it("refuses http links", async () => {
    const { deps, seen } = net({});
    expect(await refused("http://example.gov/t.pdf", deps)).toMatch(/must start with https/);
    expect(seen).toHaveLength(0);
  });

  it("refuses a non-default port", async () => {
    const { deps, seen } = net({});
    await refused("https://example.gov:8443/t.pdf", deps);
    expect(seen).toHaveLength(0);
  });

  it("refuses text that is not a link", async () => {
    const { deps } = net({});
    await refused("not a link", deps);
  });

  for (const ip of ["10.0.0.5", "127.0.0.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
    it(`refuses a host resolving to ${ip}`, async () => {
      const { deps, seen } = net({}, { "inside.example": [ip] });
      expect(await refused("https://inside.example/t.pdf", deps)).toMatch(/address/i);
      expect(seen).toHaveLength(0);
    });
  }

  it("refuses a host resolving to a public and a private address", async () => {
    const { deps, seen } = net({}, { "mixed.example": ["93.184.216.34", "10.0.0.5"] });
    await refused("https://mixed.example/t.pdf", deps);
    expect(seen).toHaveLength(0);
  });

  it("refuses a literal private IP host", async () => {
    const { deps, seen } = net({});
    await refused("https://127.0.0.1/x.pdf", deps);
    await refused("https://[::1]/x.pdf", deps);
    expect(seen).toHaveLength(0);
  });

  it("refuses a redirect to a private address", async () => {
    const { deps, seen } = net({ "https://example.gov/t.pdf": redirect("http://169.254.169.254/") });
    await refused("https://example.gov/t.pdf", deps);
    expect(seen).toEqual(["https://example.gov/t.pdf"]);
  });

  it("re-checks the host of an https redirect", async () => {
    const { deps, seen } = net({ "https://example.gov/t.pdf": redirect("https://inside.example/t.pdf") },
      { "inside.example": ["10.1.2.3"] });
    await refused("https://example.gov/t.pdf", deps);
    expect(seen).toHaveLength(1);
  });

  it("follows up to 3 redirects to a public PDF", async () => {
    const { deps } = net({
      "https://a.example/1": redirect("https://a.example/2"),
      "https://a.example/2": redirect("/3"),
      "https://a.example/3": redirect("https://b.example/t.pdf"),
      "https://b.example/t.pdf": pdfOk,
    });
    expect(await fetchPdf("https://a.example/1", deps)).toEqual(PDF);
  });

  it("refuses a 4th redirect", async () => {
    const { deps } = net({
      "https://a.example/1": redirect("https://a.example/2"),
      "https://a.example/2": redirect("https://a.example/3"),
      "https://a.example/3": redirect("https://a.example/4"),
      "https://a.example/4": redirect("https://b.example/t.pdf"),
      "https://b.example/t.pdf": pdfOk,
    });
    expect(await refused("https://a.example/1", deps)).toMatch(/too many redirects/);
  });

  it("knows public from private addresses (v4 and v6 lists kept apart)", () => {
    expect(isPublicIp("93.184.216.34")).toBe(true);
  });

  it("knows public from private addresses", () => {
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(isPublicIp("2606:4700:4700::1111")).toBe(true);
    expect(isPublicIp("192.168.1.1")).toBe(false);
    expect(isPublicIp("172.20.0.1")).toBe(false);
    expect(isPublicIp("::ffff:10.0.0.1")).toBe(false);
  });
});

const URL1 = "https://example.gov/t.pdf";
const one = (make: () => Response | Promise<Response>) => {
  const fetchImpl = (async () => make()) as typeof fetch;
  return { fetchImpl, lookup: async () => ["93.184.216.34"] } satisfies FetchDeps;
};

describe("tender link download limits and errors", () => {
  it("refuses a Content-Length over the cap before reading the body", async () => {
    let read = false;
    const body = new ReadableStream({ pull() { read = true; } }, { highWaterMark: 0 });
    const deps = { ...one(() => new Response(body, { headers: { "content-length": "500" } })), maxBytes: 100 };
    await refused(URL1, deps, 413);
    expect(read).toBe(false);
  });

  it("stops reading a body with no Content-Length once it passes the cap", async () => {
    let cancelled = false;
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) { if (sent >= 200) return c.close(); sent += 50; c.enqueue(new Uint8Array(50)); },
      cancel() { cancelled = true; },
    }, { highWaterMark: 0 });
    await refused(URL1, { ...one(() => new Response(body)), maxBytes: 100 }, 413);
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(200);
  });

  it("gives up on a server that never answers", async () => {
    const fetchImpl = ((_u: string, init?: RequestInit) => new Promise((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
    })) as typeof fetch;
    const msg = await refused(URL1, { fetchImpl, lookup: async () => ["93.184.216.34"], timeoutMs: 50 }, 504);
    expect(msg).toMatch(/took too long/);
  });

  for (const s of [401, 403]) {
    it(`explains a ${s} as needing a login`, async () => {
      expect(await refused(URL1, one(() => new Response("no", { status: s })), 422)).toMatch(/login/);
    });
  }

  it("explains a 404 as not found", async () => {
    expect(await refused(URL1, one(() => new Response("no", { status: 404 })), 422)).toMatch(/not found/);
  });

  it("explains a network error as unreachable", async () => {
    const deps = one(() => { throw new TypeError("fetch failed"); });
    expect(await refused(URL1, deps, 422)).toMatch(/could not be reached/);
  });

  it("explains an HTML page as a likely portal page", async () => {
    const msg = await refused(URL1, one(() => new Response("<!doctype html><html>portal</html>", { status: 200 })), 415);
    expect(msg).toMatch(/portal page/);
    expect(msg).toMatch(/upload/);
  });
});
