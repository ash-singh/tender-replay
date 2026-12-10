"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NOT_CHECKED, type Finding, type ProblemGroup, type Requirement } from "@/lib/replay/schemas";
import { summarise, verdict, type IssueGroup, type Verdict } from "@/lib/replay/summary";
import { checkPdf, fileSize } from "@/lib/replay/upload";

const LABEL: Record<string, [string, string]> = {
  non_compliant: ["Does not comply", "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"],
  missing: ["Missing", "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"],
  partial: ["Partly met", "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"],
  not_checked: ["Not checked", "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"],
  met: ["Met", "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"],
};
const kind = (f: Finding) => (f.reason === NOT_CHECKED ? "not_checked" : f.status);

type Review = {
  tenderPages: number; bidPages: number | null; requirements: Requirement[]; findings: Finding[] | null;
  groups?: ProblemGroup[] | null;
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
      <span className="font-medium">{label}</span>
      <label
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!disabled) take(e.dataTransfer.files); }}
        className={`mt-1 flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed px-4 py-4 text-center text-sm transition-colors [&>span]:pointer-events-none focus-within:ring-2 focus-within:ring-slate-400 ${
          over ? "border-slate-900 bg-slate-100 dark:border-white dark:bg-slate-800"
          : error ? "border-red-400 dark:border-red-700"
          : file ? "border-emerald-500 bg-emerald-50/50 dark:border-emerald-700 dark:bg-emerald-950/20"
          : "border-slate-300 hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-500"
        } ${disabled ? "pointer-events-none opacity-60" : ""}`}>
        <input ref={input} name={name} type="file" accept="application/pdf,.pdf" required={required} className="sr-only"
          onChange={(e) => take(e.currentTarget.files)} />
        {file ? (
          <>
            <span className="font-medium break-all">{file.name}</span>
            <span className="text-xs text-slate-500">{fileSize(file.size)} · drop another PDF or click to replace</span>
          </>
        ) : (
          <>
            <span className="font-medium">{over ? "Drop it here" : "Drag a PDF here"}</span>
            <span className="text-xs text-slate-500">or <span className="underline">click to browse</span></span>
          </>
        )}
      </label>
      {file && !required && (
        <button type="button" onClick={() => take(null)} className="mt-1 text-xs underline">Remove</button>
      )}
      {error
        ? <p role="alert" className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>
        : <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export default function ReviewPage() {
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
    setElapsed(0);
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true); setErr(null); setReview(null);
    try {
      const res = await fetch("/api/review", { method: "POST", body: data });
      const body = await res.json();
      if (!res.ok) setErr(body.error ?? "Review failed");
      else setReview(body);
    } catch {
      setErr("Could not reach the server");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <Link href="/" className="text-sm underline">← Home</Link>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">Check your bid</h1>
      <p className="mt-2 max-w-3xl text-slate-600 dark:text-slate-400">
        Upload the tender as a PDF to get every requirement you must meet, with the page it comes from. Add your draft
        bid to see what is missing or wrong before you submit. Nothing you upload is stored.
      </p>

      <form onSubmit={submit} method="post" action="/api/review" encType="multipart/form-data"
        className="mt-6 rounded-lg border border-slate-200 p-5 dark:border-slate-800">
        <fieldset disabled={busy} className="grid gap-5 sm:grid-cols-2">
          <DropZone name="tender" label="Tender (PDF)" required disabled={busy} hint="Word file? Save it as PDF first." />
          <DropZone name="bid" label="Your draft bid (PDF, optional)" disabled={busy} onFile={setHasBid}
            hint="Without it, you get the tender's requirement checklist only." />
          <label className="block sm:col-span-2">
            <span className="font-medium">Access code</span>
            <input name="accessCode" type="password" autoComplete="current-password"
              className="mt-1 block w-full max-w-xs rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" />
            <span className="text-xs text-slate-500">Ask the Bid Expert team for the code.</span>
          </label>
        </fieldset>
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button disabled={busy || !ready}
            className="rounded-md bg-slate-900 px-5 py-2.5 font-medium text-white hover:bg-slate-700 disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200">
            {busy ? "Checking…" : hasBid ? "Check my bid" : "Check"}
          </button>
          {busy && (
            <p role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900 dark:border-slate-700 dark:border-t-white" />
              Reading the tender{hasBid ? " and checking your bid" : ""}: {elapsed}s. Usually 30–90 s, longer for big tenders. Keep this page open.
            </p>
          )}
        </div>
        {err && <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">{err}</p>}
      </form>

      {review?.findings && <Findings review={review} findings={review.findings} />}

      {review && (
        <Requirements requirements={review.requirements} tenderPages={review.tenderPages} collapsed={!!review.findings} />
      )}
    </main>
  );
}

function Requirements({ requirements, tenderPages, collapsed }: { requirements: Requirement[]; tenderPages: number; collapsed: boolean }) {
  const table = (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-slate-500">
          <tr><th className="py-2 pr-3">ID</th><th className="pr-3">Requirement</th><th className="pr-3">Type</th><th>Tender p.</th></tr>
        </thead>
        <tbody>
          {requirements.map((q) => (
            <tr key={q.id} className="border-t border-slate-200 align-top dark:border-slate-800">
              <td className="py-2 pr-3 font-mono">{q.id}</td>
              <td className="py-2 pr-3">{q.text}<div className="text-xs text-slate-500">Evidence: {q.evidenceNeeded}</div></td>
              <td className="py-2 pr-3">{q.category} · {q.consequence === "exclusion" ? "could exclude" : "points"}</td>
              <td className="py-2">{q.sourcePage}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  const heading = `All ${requirements.length} requirements in the tender (${tenderPages} pages)`;
  return collapsed ? (
    <details className="mt-10 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <summary className="cursor-pointer font-semibold">{heading}</summary>
      {table}
    </details>
  ) : (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{heading}</h2>
      {table}
    </section>
  );
}

const TONE: Record<Verdict["tone"], string> = {
  red: "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200",
  amber: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  green: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
};

const SECTIONS = [
  { key: "exclusion", title: "Could get your bid thrown out", cls: "text-red-700 dark:text-red-400", collapsed: false },
  { key: "points", title: "Will cost you points", cls: "text-amber-700 dark:text-amber-400", collapsed: false },
  { key: "notChecked", title: "Not checked", cls: "text-slate-600 dark:text-slate-400", collapsed: false },
  { key: "met", title: "Met", cls: "text-emerald-700 dark:text-emerald-400", collapsed: true },
] as const;

function FindingCard({ f, q }: { f: Finding; q?: Requirement }) {
  const [label, cls] = LABEL[kind(f)];
  return (
    <li className="py-3">
      <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:gap-3">
        <span className={`mt-0.5 shrink-0 rounded px-2 py-0.5 text-center text-xs font-medium sm:w-28 ${cls}`}>{label}</span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{q?.text ?? f.reqId}</p>
          <p className="text-xs text-slate-500">{f.reqId} · tender p.{q?.sourcePage}</p>
          <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-300">{f.reason}</p>
          {f.bidEvidence && (
            <blockquote className="mt-1.5 border-l-2 border-slate-300 pl-3 text-xs text-slate-500 dark:border-slate-700">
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
  // Problems come as issues (groups); not-checked and met rows stay flat, one issue each.
  const asIssues = (key: (typeof SECTIONS)[number]["key"]): IssueGroup[] =>
    key === "exclusion" || key === "points" ? summary[key] : summary[key].map((f) => ({ title: "", findings: [f] }));
  const shown = SECTIONS.filter(({ key }) => summary[key].length > 0);
  const issues = (key: (typeof SECTIONS)[number]["key"]) => (
    <ul className="mt-2 space-y-3">
      {asIssues(key).map((g) => (
        <li key={g.findings[0].reqId} className="rounded-lg border border-slate-200 px-4 dark:border-slate-800">
          {g.findings.length > 1 && (
            <p className="pt-3 font-semibold">{g.title} <span className="text-xs font-normal text-slate-500">({g.findings.length} requirements)</span></p>
          )}
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {g.findings.map((f) => <FindingCard key={f.reqId} f={f} q={req.get(f.reqId)} />)}
          </ul>
        </li>
      ))}
    </ul>
  );
  return (
    <section className="mt-8">
      <div ref={top} className={`scroll-mt-4 rounded-lg border p-5 ${TONE[v.tone]}`}>
        <p className="text-xs font-medium uppercase tracking-wide opacity-80">Verdict</p>
        <p className="mt-1 text-2xl font-bold">{v.title}</p>
        {v.readiness !== null && <p className="mt-1 text-sm">Bid readiness <span className="font-semibold tabular-nums">{v.readiness}/100</span></p>}
        <nav className="mt-3 flex flex-wrap gap-2 text-sm">
          {shown.map(({ key, title }) => (
            <a key={key} href={`#${key}`}
              onClick={() => { const el = document.getElementById(key); if (el instanceof HTMLDetailsElement) el.open = true; }}
              className="rounded-full border border-current/20 bg-white/60 px-3 py-1 hover:bg-white dark:bg-black/20 dark:hover:bg-black/40">
              {title}: <span className="font-semibold tabular-nums">{summary[key].length}</span>
            </a>
          ))}
        </nav>
        <p className="mt-3 text-xs opacity-80">Checked against {findings.length} requirements · bid {review.bidPages} pages. AI can miss things: read the tender too.</p>
      </div>
      {shown.map(({ key, title, cls, collapsed }) =>
        collapsed ? (
          <details key={key} id={key} className="mt-8 scroll-mt-4">
            <summary className={`cursor-pointer font-semibold ${cls}`}>{title} ({summary[key].length})</summary>
            {issues(key)}
          </details>
        ) : (
          <div key={key} id={key} className="mt-8 scroll-mt-4">
            <h3 className={`font-semibold ${cls}`}>{title} ({summary[key].length})</h3>
            {issues(key)}
          </div>
        ),
      )}
    </section>
  );
}
