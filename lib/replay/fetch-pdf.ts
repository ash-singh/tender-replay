/** Download a tender PDF from a public link. Bytes stay in memory; nothing is stored.
 *
 *  The server is the one fetching, so the link must not become a way to reach internal addresses (SSRF):
 *  https on the default port only, every address the host resolves to must be public, and redirects are
 *  followed by hand so each hop is checked the same way.
 *  Known limit: DNS is checked before the fetch, so DNS rebinding between check and connect is not closed. */
import { lookup as dnsLookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

export type FetchDeps = {
  fetchImpl?: typeof fetch;
  lookup?: (host: string) => Promise<string[]>;
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
};

export class LinkError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// Two lists: Node's BlockList matches IPv4 addresses against IPv4-mapped IPv6 rules, so the v6 rules
// (which refuse every ::ffff:0:0/96 address) must only ever see v6 input.
const blockedV4 = new BlockList();
const blockedV6 = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blockedV4.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 96], // unspecified, loopback and IPv4-compatible forms
  ["::ffff:0:0", 96], // IPv4-mapped: never a normal DNS answer, so refuse rather than unwrap
  ["64:ff9b::", 96], ["100::", 64], ["2001:db8::", 32], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) blockedV6.addSubnet(net, bits, "ipv6");

export function isPublicIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return !blockedV4.check(ip, "ipv4");
  if (v === 6) return !blockedV6.check(ip, "ipv6");
  return false;
}

const defaultLookup = async (host: string) => (await dnsLookup(host, { all: true })).map((a) => a.address);

const BLOCKED = "That link points to a private or internal address, so it can't be fetched.";

async function checkUrl(raw: string, lookup: (host: string) => Promise<string[]>): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new LinkError(400, "That is not a valid link. It must start with https://");
  }
  if (url.protocol !== "https:") throw new LinkError(400, "The link must start with https://");
  if (url.port !== "") throw new LinkError(400, "The link must use the normal https port.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  let addresses: string[];
  if (isIP(host)) addresses = [host];
  else {
    try {
      addresses = await lookup(host);
    } catch {
      throw new LinkError(422, "That link could not be reached. Check the address.");
    }
  }
  if (addresses.length === 0 || !addresses.every(isPublicIp)) throw new LinkError(400, BLOCKED);
  return url;
}

const REDIRECT = new Set([301, 302, 303, 307, 308]);

const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;
const TIMEOUT = "The tender's website took too long to answer. Try again, or download the PDF and upload it.";

export async function fetchPdf(
  raw: string,
  { fetchImpl = fetch, lookup = defaultLookup, maxBytes = 25 * 1024 * 1024, timeoutMs = 20_000, maxRedirects = 3 }: FetchDeps = {},
): Promise<Uint8Array> {
  const signal = AbortSignal.timeout(timeoutMs);
  let url = await checkUrl(raw, lookup);
  for (let hop = 0; ; hop++) {
    let res: Response;
    try {
      res = await fetchImpl(url.href, { redirect: "manual", signal });
    } catch {
      if (signal.aborted) throw new LinkError(504, TIMEOUT);
      throw new LinkError(422, "That link could not be reached. Check the address.");
    }
    const location = res.headers.get("location");
    if (REDIRECT.has(res.status) && location) {
      await res.body?.cancel().catch(() => {});
      if (hop >= maxRedirects) throw new LinkError(400, "That link has too many redirects.");
      url = await checkUrl(new URL(location, url).href, lookup);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel().catch(() => {});
      if (res.status === 401 || res.status === 403) {
        throw new LinkError(422, "That link needs a login. Download the PDF and upload it instead.");
      }
      if (res.status === 404 || res.status === 410) throw new LinkError(422, "Nothing was found at that link (not found).");
      throw new LinkError(422, `The tender's website answered with an error (${res.status}). Try again, or upload the PDF.`);
    }
    const bytes = await readCapped(res, maxBytes, signal);
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") {
      throw new LinkError(415, "That link is not a PDF. It may be a portal page: download the PDF from it and upload it instead.");
    }
    return bytes;
  }
}

/** Read the body but stop once it passes the cap, whatever Content-Length says (or doesn't). */
async function readCapped(res: Response, maxBytes: number, signal: AbortSignal): Promise<Uint8Array> {
  const tooBig = new LinkError(413, `The tender at that link is over ${mb(maxBytes)}.`);
  const declared = Number(res.headers.get("content-length"));
  if (declared > maxBytes) {
    await res.body?.cancel().catch(() => {});
    throw tooBig;
  }
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw tooBig;
      }
      chunks.push(value);
    }
  } catch (e) {
    if (e instanceof LinkError) throw e;
    if (signal.aborted) throw new LinkError(504, TIMEOUT);
    throw new LinkError(422, "The download from that link broke off. Try again, or upload the PDF.");
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}
