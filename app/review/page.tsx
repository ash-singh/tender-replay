"use client";
import Link from "next/link";
import { useState } from "react";
import { NOT_CHECKED, type Finding, type Requirement } from "@/lib/replay/schemas";
import { headline, summarise, type Summary } from "@/lib/replay/summary";

const LABEL: Record<string, [string, string]> = {
  non_compliant: ["Does not comply", "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"],
  missing: ["Missing", "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"],
  partial: ["Partly met", "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"],
  not_checked: ["Not checked", "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"],
  met: ["Met", "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"],
};
const kind = (f: Finding) => (f.reason === NOT_CHECKED ? "not_checked" : f.status);

type Review = { tenderPages: number; bidPages: number | null; requirements: Requirement[]; findings: Finding[] | null };

export default function ReviewPage() {
  const [mode, setMode] = useState<"file" | "link">("file");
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
        Upload the tender as a PDF, or paste a direct link to it, to get every requirement you must meet, with the page it comes from. Add your draft
        bid to see what is missing or wrong before you submit. Nothing you upload is stored.
      </p>

      <form onSubmit={submit} className="mt-6 space-y-4 rounded-lg border border-slate-200 p-5 dark:border-slate-800">
        <fieldset>
          <legend className="font-medium">Tender (PDF)</legend>
          <div className="mt-1 flex gap-4 text-sm">
            <label className="flex items-center gap-1">
              <input type="radio" name="tenderMode" checked={mode === "file"} onChange={() => setMode("file")} /> Upload PDF
            </label>
            <label className="flex items-center gap-1">
              <input type="radio" name="tenderMode" checked={mode === "link"} onChange={() => setMode("link")} /> Paste link
            </label>
          </div>
          {mode === "file" ? (
            <label className="mt-2 block">
              <span className="sr-only">Tender PDF file</span>
              <input name="tender" type="file" accept="application/pdf,.pdf" required
                className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 dark:file:bg-slate-800" />
              <span className="text-xs text-slate-500">Word file? Save it as PDF first.</span>
            </label>
          ) : (
            <label className="mt-2 block">
              <span className="sr-only">Link to the tender PDF</span>
              <input name="tenderUrl" type="url" required placeholder="https://…/tender.pdf"
                className="block w-full rounded-md border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" />
              <span className="text-xs text-slate-500">
                Must be a direct link to the PDF (the address ends in .pdf or downloads the file). Portal pages and links that need a login won&apos;t work — download the PDF and upload it instead.
              </span>
            </label>
          )}
        </fieldset>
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

const SECTIONS: { key: keyof Summary; title: string; cls: string }[] = [
  { key: "exclusion", title: "Could get your bid thrown out", cls: "text-red-700 dark:text-red-400" },
  { key: "points", title: "Will cost you points", cls: "text-amber-700 dark:text-amber-400" },
  { key: "notChecked", title: "Not checked", cls: "text-slate-600 dark:text-slate-400" },
  { key: "met", title: "Met", cls: "text-emerald-700 dark:text-emerald-400" },
];

function Findings({ review, findings }: { review: Review; findings: Finding[] }) {
  const req = new Map(review.requirements.map((q) => [q.id, q]));
  const summary = summarise(review.requirements, findings);
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{headline(summary)}</h2>
      <p className="text-sm text-slate-500">Checked against {findings.length} requirements · bid {review.bidPages} pages. AI can miss things: read the tender too.</p>
      {SECTIONS.filter(({ key }) => summary[key].length > 0).map(({ key, title, cls }) => (
        <div key={key} className="mt-6">
          <h3 className={`font-semibold ${cls}`}>{title} ({summary[key].length})</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500">
                <tr><th className="py-2 pr-3">Status</th><th className="pr-3">Requirement</th><th>Why</th></tr>
              </thead>
              <tbody>
                {summary[key].map((f) => {
                  const q = req.get(f.reqId);
                  const [label, cls] = LABEL[kind(f)];
                  return (
                    <tr key={f.reqId} className="border-t border-slate-200 align-top dark:border-slate-800">
                      <td className="py-2 pr-3 whitespace-nowrap"><span className={`rounded px-2 py-0.5 text-xs ${cls}`}>{label}</span></td>
                      <td className="py-2 pr-3">{q?.text}<div className="text-xs text-slate-500">{f.reqId} · tender p.{q?.sourcePage}</div></td>
                      <td className="py-2">{f.reason}{f.bidEvidence && <div className="text-xs text-slate-500">Your bid p.{f.bidPage}: “{f.bidEvidence}”</div>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </section>
  );
}
