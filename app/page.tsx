import Link from "next/link";
import { listCases } from "@/lib/replay/cases";
import { RunButton } from "./RunButton";

export const dynamic = "force-dynamic";

export default async function Home() {
  const cases = await listCases();
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-bold">Tender Replay</h1>
      <p className="mt-2 text-slate-600 dark:text-slate-400">
        Run AI blind over a finished tender and its bid. Build the requirement matrix, check the bid, then score the findings
        against what really happened: caught, missed, false alarms.
      </p>
      <ul className="mt-8 space-y-3">
        {cases.map((c) => (
          <li key={c.id} className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <div className="font-semibold">{c.title}</div>
            <div className="text-sm text-slate-500">{c.buyer}</div>
            <div className="mt-3 flex items-center gap-3">
              {c.hasResult && <Link className="text-sm font-medium underline" href={`/case/${c.id}`}>View scorecard →</Link>}
              <RunButton caseId={c.id} label={c.hasResult ? "Re-run" : "Run replay"} />
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
