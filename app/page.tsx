import Link from "next/link";
import { listCases } from "@/lib/replay/cases";
import { replayEnabled } from "@/lib/replay/run";
import { RunButton } from "./RunButton";

export const dynamic = "force-dynamic";

const STEPS = [
  ["Upload", "The tender as a PDF, and your draft bid if you have one."],
  ["Get a verdict", "With your bid: ready to submit or not, and Bid readiness out of 100. Tender alone: a checklist of every requirement."],
  ["Fix what matters", "Issues that could get your bid thrown out come first, then what will cost you points."],
];

export default async function Home() {
  const cases = await listCases();
  return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <p className="text-sm font-semibold tracking-wide text-slate-500 uppercase">Bid Expert</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">Find what could lose you the tender, before you submit.</h1>
      <p className="mt-4 text-lg text-slate-600 dark:text-slate-400">
        Tenders run to hundreds of pages, and missing one requirement can get a bid excluded. Bid Expert reads the tender,
        lists every requirement with its page, and checks your draft bid against each one.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Link href="/review" className="rounded-md bg-slate-900 px-5 py-2.5 font-medium text-white hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200">
          Check your bid →
        </Link>
        <span className="text-sm text-slate-500">Nothing you upload is stored.</span>
      </div>

      <ol className="mt-10 grid gap-4 sm:grid-cols-3">
        {STEPS.map(([title, text], i) => (
          <li key={title} className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <div className="text-sm font-semibold text-slate-500">{i + 1}</div>
            <div className="mt-1 font-semibold">{title}</div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{text}</p>
          </li>
        ))}
      </ol>

      {cases.length > 0 && (
        <section className="mt-12">
          <h2 className="text-lg font-semibold">See how accurate it is</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            We ran Bid Expert on a sample tender and bid with flaws we planted on purpose, then counted what it caught.
          </p>
          <ul className="mt-3 space-y-3">
            {cases.map((c) => (
              <li key={c.id} className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
                <div className="font-semibold">{c.title}</div>
                <div className="text-sm text-slate-500">{c.buyer}</div>
                <div className="mt-3 flex items-center gap-3">
                  {c.hasResult && <Link className="text-sm font-medium underline" href={`/case/${c.id}`}>See how accurate the AI was →</Link>}
                  {replayEnabled() && <RunButton caseId={c.id} label={c.hasResult ? "Re-run" : "Run replay"} />}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
