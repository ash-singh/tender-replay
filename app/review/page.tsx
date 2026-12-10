"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { NOT_CHECKED, type Finding, type ProblemGroup, type Requirement } from "@/lib/replay/schemas";
import { headline, summarise, verdict, type IssueGroup, type Verdict } from "@/lib/replay/summary";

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

export default function ReviewPage() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setErr(null); setReview(null);
    try {
      const res = await fetch("/api/review", { method: "POST", body: new FormData(e.currentTarget) });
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
      <h1 className="mt-2 text-3xl font-bold">Check a tender before you bid</h1>
      <p className="mt-2 text-slate-600 dark:text-slate-400">
        Upload the tender as a PDF to get every requirement you must meet, with the page it comes from. Add your draft
        bid to see what is missing or wrong before you submit. Nothing you upload is stored.
      </p>

      <form onSubmit={submit} className="mt-6 space-y-4 rounded-lg border border-slate-200 p-5 dark:border-slate-800">
        <label className="block">
          <span className="font-medium">Tender (PDF)</span>
          <input name="tender" type="file" accept="application/pdf,.pdf" required
            className="mt-1 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 dark:file:bg-slate-800" />
          <span className="text-xs text-slate-500">Word file? Save it as PDF first.</span>
        </label>
        <label className="block">
          <span className="font-medium">Your draft bid (PDF, optional)</span>
          <input name="bid" type="file" accept="application/pdf,.pdf"
            className="mt-1 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 dark:file:bg-slate-800" />
        </label>
        <label className="block">
          <span className="font-medium">Access code</span>
          <input name="accessCode" type="password" autoComplete="current-password"
            className="mt-1 block w-full max-w-xs rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" />
          <span className="text-xs text-slate-500">Ask the Tender Replay team for the code.</span>
        </label>
        <button disabled={busy}
          className="rounded-md bg-slate-900 px-4 py-2 font-medium text-white disabled:opacity-50 dark:bg-white dark:text-slate-900">
          {busy ? "Reading your documents… (30–90 s, longer for big tenders)" : "Check"}
        </button>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      </form>

      {review?.findings && <Findings review={review} findings={review.findings} />}

      {review && (
        <section className="mt-8">
          <h2 className="text-lg font-semibold">{review.requirements.length} requirements in {review.tenderPages} pages</h2>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500">
                <tr><th className="py-2 pr-3">ID</th><th className="pr-3">Requirement</th><th className="pr-3">Type</th><th>Tender p.</th></tr>
              </thead>
              <tbody>
                {review.requirements.map((q) => (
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
        </section>
      )}
    </main>
  );
}

const TONE: Record<Verdict["tone"], string> = {
  red: "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200",
  amber: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  green: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
};

const SECTIONS = [
  { key: "exclusion", title: "Could get your bid thrown out", cls: "text-red-700 dark:text-red-400" },
  { key: "points", title: "Will cost you points", cls: "text-amber-700 dark:text-amber-400" },
  { key: "notChecked", title: "Not checked", cls: "text-slate-600 dark:text-slate-400" },
  { key: "met", title: "Met", cls: "text-emerald-700 dark:text-emerald-400" },
] as const;

function Findings({ review, findings }: { review: Review; findings: Finding[] }) {
  const req = new Map(review.requirements.map((q) => [q.id, q]));
  const summary = summarise(review.requirements, findings, review.groups);
  const v = verdict(summary);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [review]);
  // Problems come as issues (groups); not-checked and met rows stay flat, one issue each.
  const asIssues = (key: (typeof SECTIONS)[number]["key"]): IssueGroup[] =>
    key === "exclusion" || key === "points" ? summary[key] : summary[key].map((f) => ({ title: "", findings: [f] }));
  const row = (f: Finding) => {
    const q = req.get(f.reqId);
    const [label, cls] = LABEL[kind(f)];
    return (
      <tr key={f.reqId} className="border-t border-slate-200 align-top dark:border-slate-800">
        <td className="py-2 pr-3 whitespace-nowrap"><span className={`rounded px-2 py-0.5 text-xs ${cls}`}>{label}</span></td>
        <td className="py-2 pr-3">{q?.text}<div className="text-xs text-slate-500">{f.reqId} · tender p.{q?.sourcePage}</div></td>
        <td className="py-2">{f.reason}{f.bidEvidence && <div className="text-xs text-slate-500">Your bid p.{f.bidPage}: “{f.bidEvidence}”</div>}</td>
      </tr>
    );
  };
  return (
    <section className="mt-8">
      <div ref={top} className={`scroll-mt-4 rounded-lg border p-5 ${TONE[v.tone]}`}>
        <p className="text-xs font-medium uppercase tracking-wide opacity-80">Verdict</p>
        <p className="mt-1 text-2xl font-bold">{v.title}</p>
        {v.readiness !== null && <p className="mt-1 text-sm">Bid readiness {v.readiness}/100</p>}
        {v.caution && <p className="mt-2 text-sm opacity-80">AI can miss things. Read the tender too.</p>}
      </div>
      <h2 className="mt-6 text-lg font-semibold">{headline(summary)}</h2>
      <p className="text-sm text-slate-500">Checked against {findings.length} requirements · bid {review.bidPages} pages.{!v.caution && " AI can miss things: read the tender too."}</p>
      {SECTIONS.filter(({ key }) => summary[key].length > 0).map(({ key, title, cls }) => (
        <div key={key} className="mt-6">
          <h3 className={`font-semibold ${cls}`}>{title} ({summary[key].length})</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500">
                <tr><th className="py-2 pr-3">Status</th><th className="pr-3">Requirement</th><th>Why</th></tr>
              </thead>
              {asIssues(key).map((g) => (
                <tbody key={g.findings[0].reqId}>
                  {g.findings.length > 1 && (
                    <tr className="border-t border-slate-200 dark:border-slate-800">
                      <td colSpan={3} className="pt-3 pb-1 font-semibold">{g.title} <span className="text-xs font-normal text-slate-500">({g.findings.length} requirements)</span></td>
                    </tr>
                  )}
                  {g.findings.map(row)}
                </tbody>
              ))}
            </table>
          </div>
        </div>
      ))}
    </section>
  );
}
