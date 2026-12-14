import { timingSafeEqual } from "node:crypto";
import { callClaude, type CallJson } from "./llm";
import { PageLimitError, parsePdf, withOcr, type ParsedPdf } from "./ingest";
import { claudeOcr, OCR_LIMITS, type OcrPage, type OcrReport } from "./ocr";
import { runBlind } from "./pipeline";
import { groupProblems } from "./group";
import { MAX_UPLOAD_BYTES } from "./upload";

/** Upload limits. Tenders run to hundreds of pages, so the tender cap is high; the bid is re-sent per batch of
 *  15 requirements, so its cost grows with both documents and its cap is lower. Scanned pages are OCR'd up to
 *  maxOcrPages per document; the rest are marked unreadable so the checker reports them as "cannot verify". */
export const LIMITS = { maxBytes: MAX_UPLOAD_BYTES, maxTenderPages: 300, maxBidPages: 150, maxOcrPages: OCR_LIMITS.maxPages };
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

async function readPdf(file: File, label: string, maxBytes: number, maxPages: number, signatures = false): Promise<ParsedPdf> {
  if (file.size > maxBytes) throw new Rejection(413, `The ${label} is over ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  return parseUpload(new Uint8Array(await file.arrayBuffer()), label, maxPages, signatures);
}

/** The checks every tender or bid goes through. Reads the text layer and finds scanned pages; calls no Claude. */
async function parseUpload(bytes: Uint8Array, label: string, maxPages: number, signatures: boolean): Promise<ParsedPdf> {
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") throw new Rejection(415, `The ${label} must be a PDF file.`);
  let parsed: ParsedPdf;
  try {
    parsed = await parsePdf(bytes, { signatures, maxPages });
  } catch (e) {
    if (e instanceof PageLimitError) throw new Rejection(413, `The ${label} has ${e.pages} pages; the limit is ${maxPages}.`);
    throw new Rejection(422, `The ${label} PDF could not be read. Try saving it as PDF again.`);
  }
  if (!parsed.pages.some((p) => p.text.trim()) && !parsed.scanned.length) {
    throw new Rejection(422, `The ${label} PDF has no text or scanned pages we can read. Try saving it as PDF again.`);
  }
  return parsed;
}

/** What the bidder is told about scanned pages: how many were read, and which could not be. */
export type OcrNote = { read: number; skipped: number[]; failed: number[]; marked: number };
const note = (r: OcrReport): OcrNote => ({ read: r.read.length, skipped: r.skipped, failed: r.failed, marked: r.marked.length });

/** End-user review: tender PDF + optional draft bid PDF. Blind phase only, in memory; stores nothing.
 *  Every rejection happens before any Claude call. */
export async function handleReview(
  req: Request,
  { llm = callClaude, ocr = claudeOcr, limiter = appLimiter, limits = {}, access = envAccess() }: {
    llm?: CallJson; ocr?: OcrPage; limiter?: { take(): boolean }; limits?: Partial<typeof LIMITS>; access?: Access;
  } = {},
): Promise<Response> {
  const lim = { ...LIMITS, ...limits };
  const started = Date.now();
  try {
    const form = await req.formData();
    checkAccess(form.get("accessCode"), access);
    // Order: access → read → limiter → Claude.
    const tenderFile = form.get("tender");
    if (!(tenderFile instanceof File) || tenderFile.size === 0) throw new Rejection(400, "Upload the tender as a PDF.");
    const bidFile = form.get("bid");
    const tenderPdf = await readPdf(tenderFile, "tender", lim.maxBytes, lim.maxTenderPages);
    const bidPdf = bidFile instanceof File && bidFile.size > 0
      ? await readPdf(bidFile, "draft bid", lim.maxBytes, lim.maxBidPages, true) : null;
    if (!limiter.take()) throw new Rejection(429, "Too many reviews this hour. Try again later.");
    // Claude calls start here: OCR of scanned pages (both documents at once), then extract and check.
    const ocrOpts = { maxPages: lim.maxOcrPages };
    const [tender, bid] = await Promise.all([
      withOcr(tenderPdf, ocr, ocrOpts),
      bidPdf ? withOcr(bidPdf, ocr, ocrOpts) : null,
    ]);
    const { requirements, findings } = await runBlind(tender.pages, bid?.pages ?? null, llm);
    // Grouping is for the bidder's view only, so it stays out of runBlind (replay scoring is per requirement).
    const groups = findings ? await groupProblems(requirements, findings, llm) : null;
    // One line per check, numbers only (no file names or text), so the host's logs show real use.
    console.log(JSON.stringify({
      event: "check", tenderPages: tender.pages.length, bidPages: bid?.pages.length ?? null,
      requirements: requirements.length, findings: findings?.length ?? null, ms: Date.now() - started,
    }));
    return Response.json({
      tenderPages: tender.pages.length, bidPages: bid?.pages.length ?? null, requirements, findings, groups,
      ocr: { tender: note(tender.report), bid: bid ? note(bid.report) : null },
    });
  } catch (e) {
    if (e instanceof Rejection) return Response.json({ error: e.message }, { status: e.status });
    console.error("review failed", e);
    return Response.json({ error: "The review failed. Try again." }, { status: 502 });
  }
}
