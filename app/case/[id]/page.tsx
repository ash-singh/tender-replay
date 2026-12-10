import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadResult } from "@/lib/replay/cases";
import { isPlaceholderReview } from "@/lib/replay/schemas";
import { MINUTES_PER_PAGE } from "@/lib/replay/score";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "How accurate the AI was",
  description: "We tested Bid Expert on a sample tender and a bid with mistakes we added on purpose. See what it found.",
};

const pct = (x: number) => `${Math.round(x * 100)}%`;
const STATUS: Record<string, string> = {
  met: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  partial: "bg-amber-50 text-amber-800 ring-amber-200",
  missing: "bg-red-50 text-red-800 ring-red-200",
  non_compliant: "bg-red-50 text-red-800 ring-red-200",
  unverifiable: "bg-slate-50 text-slate-700 ring-slate-200",
};
const STATUS_LABEL: Record<string, string> = { met: "✓ Met", partial: "! Partly met", missing: "✕ Missing", non_compliant: "✕ Does not comply", unverifiable: "? Cannot verify" };

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-3xl font-bold tabular-nums text-brand-900">{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await loadResult(id);
  if (!r) notFound();
  const s = r.scorecard;
  const req = new Map(r.requirements.map((q) => [q.id, q]));
  const fnd = new Map(r.findings.map((f) => [f.reqId, f]));
  const issue = new Map(r.answerKey.issues.map((i) => [i.id, i]));
  const matchByIssue = new Map(s.caught.map((m) => [m.issueId, m.reqId]));
  const flags = r.findings.filter((f) => f.status !== "met" && f.status !== "unverifiable").length;
  const hasHuman = !isPlaceholderReview(r.humanReview);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <Link href="/" className="text-sm text-brand-700 underline-offset-4 hover:underline">← Home</Link>
      <p className="mt-4 text-sm font-semibold tracking-wide text-brand-600 uppercase">Sample result</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight text-brand-900">{r.meta.title}</h1>
      <p className="text-sm text-slate-500">{r.meta.buyer} · tender {r.tenderPages} p · bid {r.bidPages} p · {r.requirements.length} requirements found · {flags} flagged</p>

      <h2 className="mt-10 text-xl font-semibold text-brand-900">How accurate the AI was</h2>
      <div className={`mt-3 grid grid-cols-2 gap-3 ${hasHuman ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
        <Stat label="Mistakes found" value={pct(s.recall)} sub={`${s.tp} of ${s.tp + s.fn} planted mistakes`} />
        <Stat label="Correct alerts" value={pct(s.precision)} sub={`${s.fp} false alarms`} />
        {hasHuman && <Stat label="Found by a person" value={s.humanRecall == null ? "–" : pct(s.humanRecall)} sub={r.humanReview ? `in a ${r.humanReview.minutes}-min manual review` : "no manual review yet"} />}
        <Stat label="Hours saved" value={(s.manualHours - s.aiMinutes / 60).toFixed(1)} sub={`${s.manualHours.toFixed(1)} h manual (${MINUTES_PER_PAGE} min/page) vs ${s.aiMinutes.toFixed(1)} min AI`} />
      </div>

      {hasHuman && s.humanMissedAiCaught.length > 0 && (
        <section className="mt-8 rounded-xl border border-brand-200 border-l-4 border-l-brand-600 bg-brand-50 p-5">
          <h2 className="text-lg font-semibold text-brand-900">A person missed these. Bid Expert found them.</h2>
          {s.humanMissedAiCaught.map((iid) => {
            const f = fnd.get(matchByIssue.get(iid)!);
            const q = req.get(matchByIssue.get(iid)!);
            return (
              <div key={iid} className="mt-3">
                <div className="font-medium">{iid}: {issue.get(iid)?.description}</div>
                <div className="text-sm text-slate-600 dark:text-slate-400">Tender p.{q?.sourcePage}: “{q?.text}”</div>
                <div className="text-sm text-slate-600 dark:text-slate-400">Bid Expert: {f?.reason}{f?.bidEvidence && <> Bid p.{f.bidPage}: “{f.bidEvidence}”</>}</div>
              </div>
            );
          })}
        </section>
      )}

      <h2 className="mt-10 text-xl font-semibold text-brand-900">The mistakes we planted</h2>
      <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"><table className="w-full text-sm">
        <tbody>
          {r.answerKey.issues.map((i) => (
            <tr key={i.id} className="border-t border-slate-100 first:border-t-0">
              <td className="py-3 pl-5 pr-3 font-mono text-xs whitespace-nowrap text-slate-500">{i.id}</td>
              <td className="py-3 pr-3">{i.description}</td>
              <td className="py-3 pr-5 whitespace-nowrap">{matchByIssue.has(i.id)
                ? <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">✓ Found ({matchByIssue.get(i.id)})</span>
                : <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800 ring-1 ring-inset ring-red-200">✕ Missed</span>}</td>
            </tr>
          ))}
        </tbody>
      </table></div>

      <h2 className="mt-10 text-xl font-semibold text-brand-900">Every requirement, one by one</h2>
      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th className="py-2.5 pl-5 pr-3 whitespace-nowrap">ID</th><th className="pr-3">Requirement</th><th className="pr-3">Tender p.</th><th className="pr-3">Status</th><th>Why</th></tr>
          </thead>
          <tbody>
            {r.requirements.map((q) => {
              const f = fnd.get(q.id)!;
              const fa = s.falseAlarms.includes(q.id);
              return (
                <tr key={q.id} className="border-t border-slate-100 align-top">
                  <td className="py-3 pl-5 pr-3 font-mono text-xs whitespace-nowrap text-slate-500">{q.id}</td>
                  <td className="py-3 pr-3">{q.text}<div className="text-xs text-slate-500">{q.category} · {q.consequence === "exclusion" ? "could exclude you" : "could cost points"}</div></td>
                  <td className="py-3 pr-3">{q.sourcePage}</td>
                  <td className="py-3 pr-3 whitespace-nowrap"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS[f.status]}`}>{STATUS_LABEL[f.status] ?? f.status}</span>{fa && <div className="mt-1 text-xs text-slate-500">false alarm</div>}</td>
                  <td className="py-3 pr-5">{f.reason}{f.bidEvidence && <div className="text-xs text-slate-500">bid p.{f.bidPage}: “{f.bidEvidence}”</div>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
