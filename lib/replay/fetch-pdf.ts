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

export async function fetchPdf(
  raw: string,
  { fetchImpl = fetch, lookup = defaultLookup, maxRedirects = 3 }: FetchDeps = {},
): Promise<Uint8Array> {
  let url = await checkUrl(raw, lookup);
  for (let hop = 0; ; hop++) {
    const res = await fetchImpl(url.href, { redirect: "manual" });
    const location = res.headers.get("location");
    if (REDIRECT.has(res.status) && location) {
      if (hop >= maxRedirects) throw new LinkError(400, "That link has too many redirects.");
      url = await checkUrl(new URL(location, url).href, lookup);
      continue;
    }
    return new Uint8Array(await res.arrayBuffer());
  }
}
