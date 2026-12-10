import { timingSafeEqual } from "node:crypto";
import { callClaude, type CallJson } from "./llm";
import { pdfBytesToPages } from "./ingest";
import { runBlind } from "./pipeline";
import { groupProblems } from "./group";
import type { Page } from "./schemas";
import { MAX_UPLOAD_BYTES } from "./upload";

/** Upload limits. Tenders run to hundreds of pages, so the tender cap is high; the bid is re-sent per batch of
 *  15 requirements, so its cost grows with both documents and its cap is lower. */
export const LIMITS = { maxBytes: MAX_UPLOAD_BYTES, maxTenderPages: 300, maxBidPages: 150 };
export const REVIEWS_PER_HOUR = 30;

/** Global (whole-app) cap on reviews per rolling hour. No login, so a per-visitor limit would be easy to dodge.
 *  In-memory: fine for one local server process. */
export function hourlyLimiter(max: number) {
  const stamps: number[] = [];
  return {
    take(now = Date.now()): boolean {
      while (stamps.length && now - stamps[0] > 3600_000) stamps.shift();
      if (stamps.length >= max) return false;
      stamps.push(now);
      return true;
    },
  };
}
const appLimiter = hourlyLimiter(REVIEWS_PER_HOUR);

class Rejection extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Feature switch for the access code (env ACCESS_CODE_REQUIRED). On unless explicitly set to false/off/0,
 *  so a typo or a missing variable keeps the gate closed. */
export function accessCodeRequired(value = process.env.ACCESS_CODE_REQUIRED): boolean {
  return !["false", "off", "0", "no"].includes((value ?? "").trim().toLowerCase());
}

/** No login, so when deployed a shared access code (env ACCESS_CODE) is what stops strangers spending the
 *  API credit. Deployed without one, reviews are refused (fail closed). Locally with none set, no code is needed.
 *  With the switch off, anyone can run a review; the hourly cap is then the only limit on spend. */
type Access = { code?: string; production: boolean; required?: boolean };
const envAccess = (): Access => ({
  code: process.env.ACCESS_CODE || undefined, production: process.env.NODE_ENV === "production",
  required: accessCodeRequired(),
});

function checkAccess(given: FormDataEntryValue | null, { code, production, required = true }: Access) {
  if (!required) return;
  if (!code) {
    if (production) throw new Rejection(503, "Reviews are not set up on this server yet.");
    return;
  }
  const a = Buffer.from(typeof given === "string" ? given.trim() : "");
  const b = Buffer.from(code);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Rejection(401, "Enter the access code you were given.");
}

async function readPdf(file: File, label: string, maxBytes: number, maxPages: number): Promise<Page[]> {
  if (file.size > maxBytes) throw new Rejection(413, `The ${label} is over ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  return bytesToPages(new Uint8Array(await file.arrayBuffer()), label, maxPages);
}

/** The checks every tender or bid goes through. */
async function bytesToPages(bytes: Uint8Array, label: string, maxPages: number): Promise<Page[]> {
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Rejection(415, `The ${label} must be a PDF file.`);
  let pages: Page[];
  try {
    pages = await pdfBytesToPages(bytes);
  } catch {
    throw new Rejection(422, `The ${label} PDF could not be read. Try saving it as PDF again.`);
  }
  if (pages.length > maxPages) throw new Rejection(413, `The ${label} has ${pages.length} pages; the limit is ${maxPages}.`);
  if (!pages.some((p) => p.text.trim())) {
    throw new Rejection(422, `The ${label} PDF has no text we can read. It may be a scan: use a PDF with selectable text.`);
  }
  return pages;
}

/** End-user review: tender PDF + optional draft bid PDF. Blind phase only, in memory; stores nothing.
 *  Every rejection happens before any Claude call. */
export async function handleReview(
  req: Request,
  { llm = callClaude, limiter = appLimiter, limits = {}, access = envAccess() }: {
    llm?: CallJson; limiter?: { take(): boolean }; limits?: Partial<typeof LIMITS>; access?: Access;
  } = {},
): Promise<Response> {
  const lim = { ...LIMITS, ...limits };
  try {
    const form = await req.formData();
    checkAccess(form.get("accessCode"), access);
    // Order: access → read → limiter → Claude.
    const tenderFile = form.get("tender");
    if (!(tenderFile instanceof File) || tenderFile.size === 0) throw new Rejection(400, "Upload the tender as a PDF.");
    const bidFile = form.get("bid");
    const tender = await readPdf(tenderFile, "tender", lim.maxBytes, lim.maxTenderPages);
    const bid = bidFile instanceof File && bidFile.size > 0
      ? await readPdf(bidFile, "draft bid", lim.maxBytes, lim.maxBidPages) : null;
    if (!limiter.take()) throw new Rejection(429, "Too many reviews this hour. Try again later.");
    const { requirements, findings } = await runBlind(tender, bid, llm);
    // Grouping is for the bidder's view only, so it stays out of runBlind (replay scoring is per requirement).
    const groups = findings ? await groupProblems(requirements, findings, llm) : null;
    return Response.json({ tenderPages: tender.length, bidPages: bid?.length ?? null, requirements, findings, groups });
  } catch (e) {
    if (e instanceof Rejection) return Response.json({ error: e.message }, { status: e.status });
    console.error("review failed", e);
    return Response.json({ error: "The review failed. Try again." }, { status: 502 });
  }
}
