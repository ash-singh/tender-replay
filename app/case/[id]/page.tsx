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
  unverifiable: "bg-surface text-ink ring-divider-strong",
};
const STATUS_LABEL: Record<string, string> = { met: "✓ Met", partial: "! Partly met", missing: "✕ Missing", non_compliant: "✕ Does not comply", unverifiable: "? Cannot verify" };

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="ds-card p-6">
      <div className="ds-eyebrow uppercase">{label}</div>
      <div className="mt-2 text-[38px] leading-[1.21] font-medium tabular-nums text-ink">{value}</div>
      {sub && <div className="mt-1 text-[13px] text-muted">{sub}</div>}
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
    <main className="mx-auto max-w-6xl px-(--ds-gutter) py-16">
      <Link href="/" className="link">← Home</Link>
      <p className="ds-eyebrow mt-8 uppercase">Sample result</p>
      <h1 className="ds-h2 mt-3 text-ink">{r.meta.title}</h1>
      <p className="ds-body mt-3">{r.meta.buyer} · tender {r.tenderPages} p · bid {r.bidPages} p · {r.requirements.length} requirements found · {flags} flagged</p>

      <h2 className="ds-card-title mt-16 text-ink">How accurate the AI was</h2>
      <div className={`mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 ${hasHuman ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
        <Stat label="Mistakes found" value={pct(s.recall)} sub={`${s.tp} of ${s.tp + s.fn} planted mistakes`} />
        <Stat label="Correct alerts" value={pct(s.precision)} sub={`${s.fp} false alarms`} />
        {hasHuman && <Stat label="Found by a person" value={s.humanRecall == null ? "–" : pct(s.humanRecall)} sub={r.humanReview ? `in a ${r.humanReview.minutes}-min manual review` : "no manual review yet"} />}
        <Stat label="Hours saved" value={(s.manualHours - s.aiMinutes / 60).toFixed(1)} sub={`${s.manualHours.toFixed(1)} h manual (${MINUTES_PER_PAGE} min/page) vs ${s.aiMinutes.toFixed(1)} min AI`} />
      </div>

      {hasHuman && s.humanMissedAiCaught.length > 0 && (
        <section className="mt-8 rounded-card bg-accent-soft p-6 sm:p-8">
          <h2 className="ds-card-title text-ink">A person missed these. Bid Expert found them.</h2>
          {s.humanMissedAiCaught.map((iid) => {
            const f = fnd.get(matchByIssue.get(iid)!);
            const q = req.get(matchByIssue.get(iid)!);
            return (
              <div key={iid} className="mt-3">
                <div className="font-medium">{iid}: {issue.get(iid)?.description}</div>
                <div className="text-sm text-muted">Tender p.{q?.sourcePage}: “{q?.text}”</div>
                <div className="text-sm text-muted">Bid Expert: {f?.reason}{f?.bidEvidence && <> Bid p.{f.bidPage}: “{f.bidEvidence}”</>}</div>
              </div>
            );
          })}
        </section>
      )}

      <h2 className="ds-card-title mt-16 text-ink">The mistakes we planted</h2>
      <div className="panel mt-6 overflow-hidden"><table className="w-full text-[15px] leading-[22px]">
        <tbody>
          {r.answerKey.issues.map((i) => (
            <tr key={i.id} className="border-t border-divider first:border-t-0">
              <td className="py-3 pl-5 pr-3 font-mono text-xs whitespace-nowrap text-muted">{i.id}</td>
              <td className="py-3 pr-3">{i.description}</td>
              <td className="py-3 pr-5 whitespace-nowrap">{matchByIssue.has(i.id)
                ? <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">✓ Found ({matchByIssue.get(i.id)})</span>
                : <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800 ring-1 ring-inset ring-red-200">✕ Missed</span>}</td>
            </tr>
          ))}
        </tbody>
      </table></div>

      <h2 className="ds-card-title mt-16 text-ink">Every requirement, one by one</h2>
      <div className="panel mt-6 overflow-x-auto">
        <table className="w-full text-[15px] leading-[22px]">
          <thead className="bg-surface text-left text-xs font-bold text-muted uppercase">
            <tr><th className="py-2.5 pl-5 pr-3 whitespace-nowrap">ID</th><th className="pr-3">Requirement</th><th className="pr-3">Tender p.</th><th className="pr-3">Status</th><th>Why</th></tr>
          </thead>
          <tbody>
            {r.requirements.map((q) => {
              const f = fnd.get(q.id)!;
              const fa = s.falseAlarms.includes(q.id);
              return (
                <tr key={q.id} className="border-t border-divider align-top">
                  <td className="py-3 pl-5 pr-3 font-mono text-xs whitespace-nowrap text-muted">{q.id}</td>
                  <td className="py-3 pr-3">{q.text}<div className="text-xs text-muted">{q.category} · {q.consequence === "exclusion" ? "could exclude you" : "could cost points"}</div></td>
                  <td className="py-3 pr-3">{q.sourcePage}</td>
                  <td className="py-3 pr-3 whitespace-nowrap"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${STATUS[f.status]}`}>{STATUS_LABEL[f.status] ?? f.status}</span>{fa && <div className="mt-1 text-xs text-muted">false alarm</div>}</td>
                  <td className="py-3 pr-5">{f.reason}{f.bidEvidence && <div className="text-xs text-muted">bid p.{f.bidPage}: “{f.bidEvidence}”</div>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
