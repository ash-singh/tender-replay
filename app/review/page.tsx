"use client";
import Link from "next/link";
import { useState } from "react";
import { isCannotCheck, NOT_CHECKED, type CauseGroup, type Finding, type Requirement } from "@/lib/replay/schemas";
import { countCauses, headline, mostSevere, summarise, type Summary } from "@/lib/replay/summary";

const LABEL: Record<string, [string, string]> = {
  non_compliant: ["Does not comply", "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"],
  missing: ["Missing", "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"],
  partial: ["Partly met", "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"],
  unverifiable: ["Cannot verify (page illegible)", "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"],
  not_checked: ["Not checked", "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"],
  cannot_check: ["Can't check from the bid", "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"],
  met: ["Met", "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"],
};
const kind = (f: Finding) => (f.reason === NOT_CHECKED ? "not_checked" : isCannotCheck(f) ? "cannot_check" : f.status);

type OcrNote = { read: number; skipped: number[]; failed: number[]; marked?: number };
type Review = {
  tenderPages: number; bidPages: number | null; requirements: Requirement[]; findings: Finding[] | null;
  groups?: CauseGroup[]; ocr?: { tender: OcrNote; bid: OcrNote | null };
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
          {busy ? "Reading your documents… (30–90 s, longer for big tenders and scanned pages)" : "Check"}
        </button>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
      </form>

      {review?.ocr && <OcrNotes ocr={review.ocr} />}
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
  { key: "unverifiable", title: "Could not verify: the page could not be read", cls: "text-slate-600 dark:text-slate-400" },
  { key: "notChecked", title: "Not checked or can't be checked from the bid", cls: "text-slate-600 dark:text-slate-400" },
  { key: "met", title: "Met", cls: "text-emerald-700 dark:text-emerald-400" },
];

function Findings({ review, findings }: { review: Review; findings: Finding[] }) {
  const req = new Map(review.requirements.map((q) => [q.id, q]));
  const summary = summarise(review.requirements, findings);
  const groups = review.groups ?? [];
  const causes = countCauses([...summary.exclusion, ...summary.points], groups);
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{headline(summary, groups)}</h2>
      <p className="text-sm text-slate-500">Checked against {findings.length} requirements · bid {review.bidPages} pages. AI can miss things: read the tender too.</p>
      {groups.length > 0 && (
        <div className="mt-4 rounded-md border border-slate-200 p-3 text-sm dark:border-slate-800">
          <div className="font-medium">{causes} distinct problem{causes === 1 ? "" : "s"}. These causes affect several requirements each: fix each once</div>
          <ul className="mt-1 list-disc pl-5">
            {groups.map((g) => <li key={g.reqIds.join()}>{g.cause} <span className="text-xs text-slate-500">({g.reqIds.join(", ")})</span></li>)}
          </ul>
        </div>
      )}
      {SECTIONS.filter(({ key }) => summary[key].length > 0).map(({ key, title, cls }) => {
        const rows = foldByCause(summary[key], key === "met" || key === "notChecked" ? [] : groups);
        const n = summary[key].length;
        return (
        <div key={key} className="mt-6">
          <h3 className={`font-semibold ${cls}`}>{title} ({rows.length === n ? n : `${rows.length} problems, ${n} requirements`})</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-slate-500">
                <tr><th className="py-2 pr-3">Status</th><th className="pr-3">Requirement</th><th>Why</th></tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  if ("cause" in row) {
                    const [label, cls] = LABEL[kind(mostSevere(row.findings))];
                    return (
                      <tr key={row.findings.map((f) => f.reqId).join()} className="border-t border-slate-200 align-top dark:border-slate-800">
                        <td className="py-2 pr-3 whitespace-nowrap"><span className={`rounded px-2 py-0.5 text-xs ${cls}`}>{label}</span></td>
                        <td className="py-2 pr-3">
                          <div className="font-medium">One cause, {row.findings.length} requirements</div>
                          <div className="text-xs text-slate-500">{row.findings.map((f) => f.reqId).join(", ")}</div>
                        </td>
                        <td className="py-2">{row.cause}
                          <details className="mt-1 text-xs text-slate-500">
                            <summary className="cursor-pointer">Show each requirement</summary>
                            <ul className="mt-1 space-y-2">
                              {row.findings.map((f) => {
                                const q = req.get(f.reqId);
                                return (
                                  <li key={f.reqId}>
                                    <span className="font-mono">{f.reqId}</span> (tender p.{q?.sourcePage}): {q?.text}
                                    <div>{f.reason}{f.bidEvidence && <> · Your bid p.{f.bidPage}: “{f.bidEvidence}”</>}</div>
                                  </li>
                                );
                              })}
                            </ul>
                          </details>
                        </td>
                      </tr>
                    );
                  }
                  const f = row;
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
        );
      })}
    </section>
  );
}

function OcrNotes({ ocr }: { ocr: { tender: OcrNote; bid: OcrNote | null } }) {
  const lines = ([["tender", ocr.tender], ["draft bid", ocr.bid]] as const).flatMap(([label, n]) => {
    if (!n) return [];
    const out: string[] = [];
    if (n.read) out.push(`${n.read} scanned page${n.read === 1 ? "" : "s"} of the ${label} read with OCR; check names, dates and figures on them against the original.`);
    if (n.skipped.length) out.push(`${n.skipped.length} scanned page${n.skipped.length === 1 ? "" : "s"} of the ${label} not read (limit reached): p.${n.skipped.join(", ")}.`);
    if (n.failed.length) out.push(`Scanned page${n.failed.length === 1 ? "" : "s"} of the ${label} could not be read: p.${n.failed.join(", ")}.`);
    if (n.marked) out.push(`${n.marked} page${n.marked === 1 ? "" : "s"} of the ${label} with a pasted signature or stamp checked visually.`);
    return out;
  });
  if (!lines.length) return null;
  return (
    <div className="mt-6 rounded-md border border-slate-200 p-3 text-sm text-slate-600 dark:border-slate-800 dark:text-slate-400">
      {lines.map((l) => <p key={l}>{l}</p>)}
    </div>
  );
}
/** Rows for one section: findings sharing a root cause fold into one row (where the first of them stands). */
type Row = Finding | { cause: string; findings: Finding[] };
function foldByCause(findings: Finding[], groups: CauseGroup[]): Row[] {
  const groupOf = new Map(groups.flatMap((g) => g.reqIds.map((id) => [id, g] as const)));
  const rows: Row[] = [];
  const open = new Map<CauseGroup, { cause: string; findings: Finding[] }>();
  for (const f of findings) {
    const g = groupOf.get(f.reqId);
    if (!g) { rows.push(f); continue; }
    const row = open.get(g);
    if (row) { row.findings.push(f); continue; }
    const fresh = { cause: g.cause, findings: [f] };
    open.set(g, fresh);
    rows.push(fresh);
  }
  // A cause with one requirement in this section is just that requirement.
  return rows.map((r) => ("cause" in r && r.findings.length === 1 ? r.findings[0] : r));
}