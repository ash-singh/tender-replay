"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { isCannotCheck, NOT_CHECKED, type Finding, type ProblemGroup, type Requirement } from "@/lib/replay/schemas";
import { summarise, verdict, type IssueGroup, type Verdict } from "@/lib/replay/summary";
import { checkPdf, fileSize, FREE_LIMITS } from "@/lib/replay/upload";
import CheckLoader from "./CheckLoader";
import { TrustBadges } from "../TrustBadges";

const LABEL: Record<string, [string, string, string]> = {
  non_compliant: ["Does not comply", "bg-red-50 text-red-800 ring-red-200", "✕"],
  missing: ["Missing", "bg-red-50 text-red-800 ring-red-200", "✕"],
  partial: ["Partly met", "bg-amber-50 text-amber-800 ring-amber-200", "!"],
  unverifiable: ["Page unreadable", "bg-surface text-ink ring-divider-strong", "?"],
  not_checked: ["Not checked", "bg-surface text-ink ring-divider-strong", "?"],
  cannot_check: ["Can't check", "bg-surface text-ink ring-divider-strong", "?"],
  met: ["Met", "bg-emerald-50 text-emerald-800 ring-emerald-200", "✓"],
};
/** Shown under the optional code field while the code is off: the same numbers the server enforces. */
const FREE_NOTE = `Without a code you get ${FREE_LIMITS.perVisitorPerDay} free checks a day: up to ${FREE_LIMITS.maxTenderPages} tender pages, `
  + `${FREE_LIMITS.maxBidPages} bid pages and ${FREE_LIMITS.maxBytes / 1024 / 1024} MB per file. A code from the Bid Expert team lifts these limits.`;

const kind = (f: Finding) => (f.reason === NOT_CHECKED ? "not_checked" : isCannotCheck(f) ? "cannot_check" : f.status);

/** What /api/review says about scanned pages of one document. */
type OcrNote = { read: number; skipped: number[]; failed: number[]; marked?: number };

type Review = {
  tenderPages: number; bidPages: number | null; requirements: Requirement[]; findings: Finding[] | null;
  groups?: ProblemGroup[] | null; ocr?: { tender: OcrNote; bid: OcrNote | null };
};

/** A PDF field you can drop a file on or click to browse. The real file input stays in the form (visually hidden),
 *  so the form still sends the file the usual way. */
function DropZone({ name, label, hint, required, disabled, onFile }: {
  name: string; label: string; hint: string; required?: boolean; disabled?: boolean; onFile?: (has: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function take(files: FileList | null) {
    const el = input.current!;
    const f = files?.[0] ?? null;
    const problem = f && checkPdf(f);
    if (!f || problem) {
      el.value = ""; setFile(null); onFile?.(false); setError(problem ?? null);
      return;
    }
    if (el.files !== files) { const dt = new DataTransfer(); dt.items.add(f); el.files = dt.files; }
    setFile(f); setError(null); onFile?.(true);
  }

  return (
    <div>
      <span className="text-[15px] font-semibold text-ink">{label}</span>
      <label
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) take(e.dataTransfer.files); }}
        className={`mt-2 flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-card border-2 border-dashed px-4 py-5 text-center text-[15px] transition-colors [&>span]:pointer-events-none focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus ${
          over ? "border-accent bg-accent-soft"
          : error ? "border-red-600"
          : file ? "border-emerald-600 bg-emerald-50/60"
          : "border-field bg-canvas hover:border-accent hover:bg-accent-soft"
        } ${disabled ? "pointer-events-none opacity-60" : ""}`}>
        <input ref={input} name={name} type="file" accept="application/pdf,.pdf" required={required} className="sr-only"
          onChange={(e) => take(e.currentTarget.files)} />
        {file ? (
          <>
            <span className="font-medium break-all">{file.name}</span>
            <span className="text-[13px] text-muted">{fileSize(file.size)} · drop another PDF or click to replace</span>
          </>
        ) : (
          <>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="mb-1 h-6 w-6 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 16V4M7 9l5-5 5 5M5 20h14" /></svg>
            <span className="font-medium">{over ? "Drop it here" : "Drag a PDF here"}</span>
            <span className="text-[13px] text-muted">or <span className="font-semibold text-accent">click to browse</span></span>
          </>
        )}
      </label>
      {file && !required && (
        <button type="button" onClick={() => take(null)} className="link mt-1 text-[13px]">Remove</button>
      )}
      {error
        ? <p role="alert" className="mt-1 text-[13px] text-red-700">{error}</p>
        : <p className="mt-1 text-[13px] text-muted">{hint}</p>}
    </div>
  );
}

export default function ReviewForm({ codeRequired }: { codeRequired: boolean }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [hasBid, setHasBid] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);

  // Until the page's script runs, a click would submit the form the browser's own way; keep Check off till then.
  useEffect(() => setReady(true), []);
  // A PDF dropped just beside a drop zone would otherwise open in this tab and throw away the form.
  useEffect(() => {
    const stop = (e: DragEvent) => e.preventDefault();
    window.addEventListener("dragover", stop);
    window.addEventListener("drop", stop);
    return () => { window.removeEventListener("dragover", stop); window.removeEventListener("drop", stop); };
  }, []);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true); setElapsed(0); setErr(null); setReview(null);
    try {
      const res = await fetch("/api/review", { method: "POST", body: data });
      const body = await res.json();
      if (!res.ok) setErr(body.error ?? "The check failed. Please try again.");
      else setReview(body);
    } catch {
      setErr("We could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-(--ds-gutter) py-16">
      <Link href="/" className="no-print link">← Home</Link>
      <h1 className="ds-h2 mt-4 text-ink">Check your bid</h1>
      <p className="ds-lead mt-4 max-w-3xl text-muted">
        Upload the tender as a PDF. You get every requirement you must meet, with the page it comes from. Add your draft
        bid to see what is missing or wrong before you submit. We keep no copy of your files.
      </p>

      <form onSubmit={submit} method="post" action="/api/review" encType="multipart/form-data"
        className="no-print panel mt-8 p-6 sm:p-8">
        <fieldset disabled={busy} className="grid gap-8 sm:grid-cols-2">
          <DropZone name="tender" label="Tender (PDF)" required disabled={busy} hint="Word file? Save it as PDF first." />
          <DropZone name="bid" label="Your draft bid (PDF, optional)" disabled={busy} onFile={setHasBid}
            hint="Without it, you get the list of requirements only." />
          <label className="block sm:col-span-2">
            <span className="text-[15px] font-semibold text-ink">{codeRequired ? "Access code" : "Access code (optional)"}</span>
            <input name="accessCode" type="password" autoComplete="off" data-1p-ignore data-lpignore="true"
              className="mt-2 block h-11 w-full max-w-xs rounded-xl border border-field bg-raised px-4 text-[15px] text-ink" />
            <span className="mt-1 block text-[13px] text-muted">{codeRequired ? "Ask the Bid Expert team for the code." : FREE_NOTE}</span>
          </label>
        </fieldset>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <button disabled={busy || !ready} className="btn-primary">
            {busy ? "Checking…" : hasBid ? "Check my bid" : "Get the checklist"}
          </button>
          {busy && <CheckLoader elapsed={elapsed} hasBid={hasBid} />}
        </div>
        <TrustBadges className="mt-6 border-t border-divider pt-6" codeRequired={codeRequired} />
        {err && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-[15px] text-red-800">{err}</p>}
      </form>

      {review?.ocr && <OcrNotes ocr={review.ocr} />}
      {review?.findings && <Findings review={review} findings={review.findings} />}

      {review && (
        <Requirements requirements={review.requirements} tenderPages={review.tenderPages} collapsed={!!review.findings} />
      )}
    </main>
  );
}

/** Scanned pages: how many were read with OCR, which could not be, and how many signature pages were checked. */
function OcrNotes({ ocr }: { ocr: { tender: OcrNote; bid: OcrNote | null } }) {
  const pages = (n: number) => (n === 1 ? "1 page" : `${n} pages`);
  const were = (n: number) => (n === 1 ? "was" : "were");
  const lines = ([["tender", ocr.tender], ["draft bid", ocr.bid]] as const).flatMap(([label, n]) => {
    if (!n) return [];
    const out: string[] = [];
    if (n.read) out.push(`${pages(n.read)} of the ${label} ${were(n.read)} scanned and read with OCR: check names, dates and figures on them against the original.`);
    if (n.skipped.length) out.push(`${pages(n.skipped.length)} of the ${label} ${were(n.skipped.length)} scanned but not read (limit reached): p.${n.skipped.join(", ")}.`);
    if (n.failed.length) out.push(`Scanned ${n.failed.length === 1 ? "page" : "pages"} of the ${label} could not be read: p.${n.failed.join(", ")}.`);
    if (n.marked) out.push(`${pages(n.marked)} of the ${label} with a pasted signature or stamp ${were(n.marked)} checked visually.`);
    return out;
  });
  if (!lines.length) return null;
  return (
    <div className="panel mt-8 px-6 py-4 text-[15px] leading-[22px] text-muted">
      {lines.map((l) => <p key={l}>{l}</p>)}
    </div>
  );
}

function Requirements({ requirements, tenderPages, collapsed }: { requirements: Requirement[]; tenderPages: number; collapsed: boolean }) {
  const table = (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full text-[15px] leading-[22px]">
        <thead className="text-left text-xs font-bold text-muted uppercase">
          <tr><th className="py-2 pr-3">ID</th><th className="pr-3">Requirement</th><th className="pr-3">Type</th><th>Tender p.</th></tr>
        </thead>
        <tbody>
          {requirements.map((q) => (
            <tr key={q.id} className="border-t border-divider align-top">
              <td className="py-2 pr-3 font-mono text-xs whitespace-nowrap text-muted">{q.id}</td>
              <td className="py-2 pr-3">{q.text}<div className="text-xs text-muted">Proof needed: {q.evidenceNeeded}</div></td>
              <td className="py-2 pr-3">{q.category} · {q.consequence === "exclusion" ? "could exclude you" : "could cost points"}</td>
              <td className="py-2">{q.sourcePage}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  const heading = `All ${requirements.length} requirements in the tender (${tenderPages} pages)`;
  return collapsed ? (
    <details className="panel mt-12 p-6">
      <summary className="cursor-pointer text-[17px] font-semibold text-ink">{heading}</summary>
      {table}
    </details>
  ) : (
    <section className="panel mt-8 p-6">
      <h2 className="ds-card-title text-ink">{heading}</h2>
      {table}
    </section>
  );
}

const TONE: Record<Verdict["tone"], string> = {
  red: "border-red-200 border-t-red-600 bg-raised text-red-900",
  amber: "border-amber-200 border-t-amber-500 bg-raised text-amber-900",
  green: "border-emerald-200 border-t-emerald-600 bg-raised text-emerald-900",
};

const SECTIONS = [
  { key: "exclusion", title: "Could get your bid excluded", cls: "text-red-700", collapsed: false },
  { key: "points", title: "Could cost you points", cls: "text-amber-700", collapsed: false },
  { key: "unverifiable", title: "Could not verify: the page could not be read", cls: "text-ink", collapsed: false },
  { key: "notChecked", title: "Not checked", cls: "text-ink", collapsed: false },
  { key: "met", title: "Met", cls: "text-emerald-700", collapsed: true },
] as const;

const RING: Record<Verdict["tone"], string> = { red: "text-red-600", amber: "text-amber-500", green: "text-emerald-600" };

/** Bid readiness as a ring gauge out of 100. */
function Readiness({ value, tone }: { value: number; tone: Verdict["tone"] }) {
  const c = 2 * Math.PI * 34;
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90" aria-hidden="true">
        <circle cx="40" cy="40" r="34" fill="none" strokeWidth="8" className="stroke-surface-strong" />
        <circle cx="40" cy="40" r="34" fill="none" strokeWidth="8" strokeLinecap="round" stroke="currentColor"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} className={RING[tone]} />
      </svg>
      <div>
        <p className="text-[38px] leading-none font-medium tabular-nums text-ink">{value}<span className="text-base font-medium text-muted">/100</span></p>
        <p className="ds-eyebrow mt-1">Bid readiness</p>
      </div>
    </div>
  );
}

function FindingCard({ f, q }: { f: Finding; q?: Requirement }) {
  const [label, cls, icon] = LABEL[kind(f)];
  return (
    <li className="py-4">
      <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:gap-3">
        <span className={`mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset sm:w-36 ${cls}`}>
          <span aria-hidden="true" className="font-bold">{icon}</span>{label}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-medium text-ink">{q?.text ?? f.reqId}</p>
          <p className="mt-1 text-[13px] text-muted"><span className="font-mono">{f.reqId}</span> · <span className="rounded-pill bg-accent-soft px-2 py-0.5 font-semibold text-accent">Tender p.{q?.sourcePage}</span></p>
          <p className="ds-body mt-2">{f.reason}</p>
          {f.bidEvidence && (
            <blockquote className="mt-3 rounded-r-lg border-l-2 border-accent bg-surface py-2 pl-3 pr-3 text-[13px] text-muted">
              Your bid p.{f.bidPage}: “{f.bidEvidence}”
            </blockquote>
          )}
        </div>
      </div>
    </li>
  );
}

function Findings({ review, findings }: { review: Review; findings: Finding[] }) {
  const req = new Map(review.requirements.map((q) => [q.id, q]));
  const summary = summarise(review.requirements, findings, review.groups);
  const v = verdict(summary);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [review]);
  // Problems come as issues (groups); unverifiable, not-checked and met rows stay flat, one issue each.
  const asIssues = (key: (typeof SECTIONS)[number]["key"]): IssueGroup[] =>
    key === "exclusion" || key === "points" ? summary[key] : summary[key].map((f) => ({ title: "", findings: [f] }));
  const shown = SECTIONS.filter(({ key }) => summary[key].length > 0);
  const issues = (key: (typeof SECTIONS)[number]["key"]) => (
    <ul className="mt-4 space-y-4">
      {asIssues(key).map((g) => (
        <li key={g.findings[0].reqId} className="panel break-inside-avoid px-6">
          {g.findings.length > 1 && (
            <p className="pt-4 text-[17px] font-semibold text-ink">{g.title} <span className="text-xs font-normal text-muted">({g.findings.length} requirements)</span></p>
          )}
          <ul className="divide-y divide-divider">
            {g.findings.map((f) => <FindingCard key={f.reqId} f={f} q={req.get(f.reqId)} />)}
          </ul>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="mt-12">
      <div ref={top} className={`scroll-mt-4 rounded-card border border-t-4 p-6 sm:p-8 ${TONE[v.tone]}`}>
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0 flex-1">
            <p className="ds-eyebrow uppercase">Verdict</p>
            <p className="mt-2 text-[24px] leading-[1.29] font-medium">{v.title}</p>
          </div>
          {v.readiness !== null && <Readiness value={v.readiness} tone={v.tone} />}
        </div>
        <nav className="mt-4 flex flex-wrap gap-2 text-sm">
          {shown.map(({ key, title }) => (
            <a key={key} href={`#${key}`}
              onClick={() => { const el = document.getElementById(key); if (el instanceof HTMLDetailsElement) el.open = true; }}
              className="rounded-pill border border-current/25 bg-raised px-3.5 py-1.5 font-medium transition-colors hover:bg-surface">
              {title}: <span className="font-semibold tabular-nums">{summary[key].length}</span>
            </a>
          ))}
        </nav>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-current/10 pt-3">
          <p className="text-[13px] text-muted">Checked against {findings.length} requirements in your {review.bidPages}-page bid. AI can miss things, so please read the tender yourself too.</p>
          <button type="button" onClick={() => window.print()}
            className="no-print btn-secondary btn-sm">
            Print or save as PDF
          </button>
        </div>
      </div>
      {shown.map(({ key, title, cls, collapsed }) =>
        collapsed ? (
          <details key={key} id={key} className="mt-12 scroll-mt-4">
            <summary className={`cursor-pointer text-[21px] leading-7 font-medium ${cls}`}>{title} ({summary[key].length})</summary>
            {issues(key)}
          </details>
        ) : (
          <div key={key} id={key} className="mt-12 scroll-mt-4">
            <h3 className={`text-[21px] leading-7 font-medium ${cls}`}>{title} ({summary[key].length})</h3>
            {issues(key)}
          </div>
        ),
      )}
    </section>
  );
}
