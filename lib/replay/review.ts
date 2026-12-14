import { timingSafeEqual } from "node:crypto";
import { callClaude, type CallJson } from "./llm";
import { PageLimitError, parsePdf, withOcr, type ParsedPdf } from "./ingest";
import { claudeOcr, OCR_LIMITS, type OcrPage, type OcrReport } from "./ocr";
import { runBlind } from "./pipeline";
import { groupProblems } from "./group";
import { FREE_LIMITS, MAX_UPLOAD_BYTES } from "./upload";

/** Upload limits. Tenders run to hundreds of pages, so the tender cap is high; the bid is re-sent per batch of
 *  15 requirements, so its cost grows with both documents and its cap is lower. Scanned pages are OCR'd up to
 *  maxOcrPages per document; the rest are marked unreadable so the checker reports them as "cannot verify". */
export const LIMITS = {
  maxBytes: MAX_UPLOAD_BYTES, maxTenderPages: 300, maxBidPages: 150,
  maxOcrPages: OCR_LIMITS.maxPages, maxMarkPages: OCR_LIMITS.maxMarkPages,
};
export type Limits = typeof LIMITS;
export const REVIEWS_PER_HOUR = 30;
const HOUR = 3600_000;
const DAY = 24 * HOUR;

/** Upload limits for a free check (no access code): see FREE_LIMITS in ./upload. */
export const FREE_UPLOAD_LIMITS: Limits = {
  maxBytes: FREE_LIMITS.maxBytes, maxTenderPages: FREE_LIMITS.maxTenderPages, maxBidPages: FREE_LIMITS.maxBidPages,
  maxOcrPages: FREE_LIMITS.maxOcrPages, maxMarkPages: FREE_LIMITS.maxMarkPages,
};

/** At most `max` takes per rolling window. In-memory: the app runs as one long-lived process (one Railway
 *  replica), so counts are exact there but start again from zero on every restart or deploy.
 *  `allowed` looks without taking, so several caps can be checked before any of them is used up. */
export function windowLimiter(max: number, windowMs: number) {
  const stamps: number[] = [];
  const prune = (now: number) => { while (stamps.length && now - stamps[0] > windowMs) stamps.shift(); };
  return {
    allowed(now = Date.now()): boolean { prune(now); return stamps.length < max; },
    take(now = Date.now()): boolean {
      prune(now);
      if (stamps.length >= max) return false;
      stamps.push(now);
      return true;
    },
  };
}

/** Global (whole-app) cap on reviews per rolling hour, for every check, with or without a code. */
export const hourlyLimiter = (max: number) => windowLimiter(max, HOUR);

/** The same cap per key (a visitor's IP). A key is dropped once its window is empty, and the whole map is swept
 *  when it gets large, so it cannot grow without bound. */
export function keyedLimiter(max: number, windowMs: number) {
  const byKey = new Map<string, number[]>();
  const live = (key: string, now: number): number[] => {
    const stamps = byKey.get(key);
    if (!stamps) return [];
    while (stamps.length && now - stamps[0] > windowMs) stamps.shift();
    if (!stamps.length) byKey.delete(key);
    return stamps;
  };
  return {
    allowed(key: string, now = Date.now()): boolean { return live(key, now).length < max; },
    take(key: string, now = Date.now()): boolean {
      if (byKey.size > 10_000) for (const k of [...byKey.keys()]) live(k, now);
      const stamps = live(key, now);
      if (stamps.length >= max) return false;
      stamps.push(now);
      byKey.set(key, stamps);
      return true;
    },
  };
}
export type FreeCaps = { visitor: ReturnType<typeof keyedLimiter>; day: ReturnType<typeof windowLimiter> };
const freeCaps: FreeCaps = {
  visitor: keyedLimiter(FREE_LIMITS.perVisitorPerDay, DAY),
  day: windowLimiter(FREE_LIMITS.perDay, DAY),
};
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
 *  With the switch off, anyone can run a free check (small files, a few per visitor and per day); the code, when
 *  given, still lifts those limits. */
type Access = { code?: string; production: boolean; required?: boolean };
const envAccess = (): Access => ({
  code: process.env.ACCESS_CODE || undefined, production: process.env.NODE_ENV === "production",
  required: accessCodeRequired(),
});

/** "full": the code was given (or none is needed locally). "free": no code, switch off; free limits apply. */
export type Tier = "full" | "free";

function sameCode(given: string, code: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(code);
  return a.length === b.length && timingSafeEqual(a, b);
}

function checkAccess(given: FormDataEntryValue | null, { code, production, required = true }: Access): Tier {
  const typed = typeof given === "string" ? given.trim() : "";
  if (required) {
    if (!code) {
      if (production) throw new Rejection(503, "Reviews are not set up on this server yet.");
      return "full";
    }
    if (!sameCode(typed, code)) throw new Rejection(401, "Enter the access code you were given.");
    return "full";
  }
  // Switch off. Running locally with no code set: no limits beyond the usual ones, as before.
  if (!production && !code) return "full";
  if (!typed) return "free";
  if (code && sameCode(typed, code)) return "full";
  throw new Rejection(401, "That access code isn't right. Leave the field empty for a free check.");
}

/** The visitor's IP as Railway's edge reports it (X-Real-IP). The edge sets it, so a client can't pick its own. */
const visitorKey = (req: Request): string => req.headers.get("x-real-ip")?.trim() || "unknown";

/** True when the Claude API refused because the workspace spend limit or the credit balance ran out. */
export function isBudgetError(e: unknown): boolean {
  return e instanceof Error && /usage limit|credit balance/i.test(e.message);
}
export const BUDGET_MESSAGE = "Checks are paused for now: this month's budget for the demo is used up. Please try again later.";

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
  { llm = callClaude, ocr = claudeOcr, limiter = appLimiter, limits = {}, freeLimits = {}, free = freeCaps,
    access = envAccess() }: {
    llm?: CallJson; ocr?: OcrPage; limiter?: { take(): boolean }; limits?: Partial<Limits>; freeLimits?: Partial<Limits>;
    free?: FreeCaps; access?: Access;
  } = {},
): Promise<Response> {
  const started = Date.now();
  try {
    const form = await req.formData();
    const tier = checkAccess(form.get("accessCode"), access);
    const lim = tier === "free" ? { ...LIMITS, ...limits, ...FREE_UPLOAD_LIMITS, ...freeLimits } : { ...LIMITS, ...limits };
    // Order: access → read → caps → Claude. A rejected upload uses up no cap.
    const tenderFile = form.get("tender");
    if (!(tenderFile instanceof File) || tenderFile.size === 0) throw new Rejection(400, "Upload the tender as a PDF.");
    const bidFile = form.get("bid");
    let tenderPdf: ParsedPdf, bidPdf: ParsedPdf | null;
    try {
      tenderPdf = await readPdf(tenderFile, "tender", lim.maxBytes, lim.maxTenderPages);
      bidPdf = bidFile instanceof File && bidFile.size > 0
        ? await readPdf(bidFile, "draft bid", lim.maxBytes, lim.maxBidPages, true) : null;
    } catch (e) {
      if (tier === "free" && e instanceof Rejection && e.status === 413) {
        throw new Rejection(413, `${e.message} That is the limit for a free check; an access code lifts it.`);
      }
      throw e;
    }
    // Free checks: look at every cap first, then take them all, so a refusal never uses up a cap.
    const visitor = visitorKey(req);
    if (tier === "free" && !free.visitor.allowed(visitor)) {
      throw new Rejection(429, `You have used your ${FREE_LIMITS.perVisitorPerDay} free checks for today. Try again tomorrow, or ask the Bid Expert team for an access code.`);
    }
    if (tier === "free" && !free.day.allowed()) {
      throw new Rejection(429, "The free checks for today are used up. Try again tomorrow, or ask the Bid Expert team for an access code.");
    }
    if (!limiter.take()) throw new Rejection(429, "Too many reviews this hour. Try again later.");
    if (tier === "free") { free.visitor.take(visitor); free.day.take(); }
    // Claude calls start here: OCR of scanned pages (both documents at once), then extract and check.
    const ocrOpts = { maxPages: lim.maxOcrPages, maxMarkPages: lim.maxMarkPages };
    const [tender, bid] = await Promise.all([
      withOcr(tenderPdf, ocr, ocrOpts),
      bidPdf ? withOcr(bidPdf, ocr, ocrOpts) : null,
    ]);
    const { requirements, findings } = await runBlind(tender.pages, bid?.pages ?? null, llm);
    // Grouping is for the bidder's view only, so it stays out of runBlind (replay scoring is per requirement).
    const groups = findings ? await groupProblems(requirements, findings, llm) : null;
    // One line per check, numbers only (no file names or text), so the host's logs show real use.
    console.log(JSON.stringify({
      event: "check", tier, tenderPages: tender.pages.length, bidPages: bid?.pages.length ?? null,
      requirements: requirements.length, findings: findings?.length ?? null, ms: Date.now() - started,
    }));
    return Response.json({
      tenderPages: tender.pages.length, bidPages: bid?.pages.length ?? null, requirements, findings, groups,
      ocr: { tender: note(tender.report), bid: bid ? note(bid.report) : null },
    });
  } catch (e) {
    if (e instanceof Rejection) return Response.json({ error: e.message }, { status: e.status });
    if (isBudgetError(e)) {
      console.error("review refused: Claude API spend limit or credit balance reached");
      return Response.json({ error: BUDGET_MESSAGE }, { status: 503 });
    }
    console.error("review failed", e);
    return Response.json({ error: "The review failed. Try again." }, { status: 502 });
  }
}
