import Link from "next/link";
import { notFound } from "next/navigation";
import { loadResult } from "@/lib/replay/cases";
import { isPlaceholderReview } from "@/lib/replay/schemas";
import { MINUTES_PER_PAGE } from "@/lib/replay/score";

export const dynamic = "force-dynamic";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const STATUS: Record<string, string> = {
  met: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300",
  partial: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  missing: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  non_compliant: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  unverifiable: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-3xl font-bold tabular-nums">{value}</div>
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
      <Link href="/" className="text-sm underline">← Cases</Link>
      <h1 className="mt-2 text-2xl font-bold">{r.meta.title}</h1>
      <p className="text-sm text-slate-500">{r.meta.buyer} · tender {r.tenderPages} p · bid {r.bidPages} p · {r.requirements.length} requirements extracted · {flags} flags</p>

      <h2 className="mt-8 text-lg font-semibold">Scorecard vs. real outcome</h2>
      <div className={`mt-3 grid grid-cols-2 gap-3 ${hasHuman ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
        <Stat label="Recall" value={pct(s.recall)} sub={`${s.tp} of ${s.tp + s.fn} known issues caught`} />
        <Stat label="Precision" value={pct(s.precision)} sub={`${s.fp} false alarms`} />
        {hasHuman && <Stat label="Human recall" value={s.humanRecall == null ? "–" : pct(s.humanRecall)} sub={r.humanReview ? `${r.humanReview.minutes}-min manual review` : "no human baseline"} />}
        <Stat label="Hours saved" value={(s.manualHours - s.aiMinutes / 60).toFixed(1)} sub={`${s.manualHours.toFixed(1)} h manual (${MINUTES_PER_PAGE} min/page) vs ${s.aiMinutes.toFixed(1)} min AI`} />
      </div>

      {hasHuman && s.humanMissedAiCaught.length > 0 && (
        <section className="mt-8 rounded-lg border-2 border-violet-500 p-5">
          <h2 className="text-lg font-semibold text-violet-700 dark:text-violet-300">Humans missed it. The AI didn’t.</h2>
          {s.humanMissedAiCaught.map((iid) => {
            const f = fnd.get(matchByIssue.get(iid)!);
            const q = req.get(matchByIssue.get(iid)!);
            return (
              <div key={iid} className="mt-3">
                <div className="font-medium">{iid}: {issue.get(iid)?.description}</div>
                <div className="text-sm text-slate-600 dark:text-slate-400">Tender p.{q?.sourcePage}: “{q?.text}”</div>
                <div className="text-sm text-slate-600 dark:text-slate-400">AI: {f?.reason}{f?.bidEvidence && <> — bid p.{f.bidPage}: “{f.bidEvidence}”</>}</div>
              </div>
            );
          })}
        </section>
      )}

      <h2 className="mt-8 text-lg font-semibold">Known issues</h2>
      <table className="mt-2 w-full text-sm">
        <tbody>
          {r.answerKey.issues.map((i) => (
            <tr key={i.id} className="border-t border-slate-200 dark:border-slate-800">
              <td className="py-2 pr-3 font-mono">{i.id}</td>
              <td className="py-2 pr-3">{i.description}</td>
              <td className="py-2 pr-3 whitespace-nowrap">{matchByIssue.has(i.id) ? <span className="text-emerald-600">✓ caught ({matchByIssue.get(i.id)})</span> : <span className="text-red-600">✗ missed</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="mt-8 text-lg font-semibold">Requirement matrix</h2>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase text-slate-500">
            <tr><th className="py-2 pr-3">ID</th><th className="pr-3">Requirement</th><th className="pr-3">Tender p.</th><th className="pr-3">Status</th><th>Reason / evidence</th></tr>
          </thead>
          <tbody>
            {r.requirements.map((q) => {
              const f = fnd.get(q.id)!;
              const fa = s.falseAlarms.includes(q.id);
              return (
                <tr key={q.id} className="border-t border-slate-200 align-top dark:border-slate-800">
                  <td className="py-2 pr-3 font-mono">{q.id}</td>
                  <td className="py-2 pr-3">{q.text}<div className="text-xs text-slate-500">{q.category} · {q.consequence === "exclusion" ? "could exclude" : "points"}</div></td>
                  <td className="py-2 pr-3">{q.sourcePage}</td>
                  <td className="py-2 pr-3"><span className={`rounded px-2 py-0.5 text-xs ${STATUS[f.status]}`}>{f.status}</span>{fa && <div className="mt-1 text-xs text-slate-500">false alarm</div>}</td>
                  <td className="py-2">{f.reason}{f.bidEvidence && <div className="text-xs text-slate-500">bid p.{f.bidPage}: “{f.bidEvidence}”</div>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
