import type { Metadata } from "next";
import Link from "next/link";
import { listCases } from "@/lib/replay/cases";
import { replayEnabled } from "@/lib/replay/run";
import { accessCodeRequired } from "@/lib/replay/review";
import { RunButton } from "./RunButton";
import { TrustBadges } from "./TrustBadges";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: "Bid Expert · Your edge for winning public tenders" }, alternates: { canonical: "/" } };

// Fade the picture's edges into the section, so no rectangle shows where the JPEG background differs slightly.
const HERO_FADE = {
  maskImage: "linear-gradient(to right, transparent, #000 6%, #000 94%, transparent), linear-gradient(to bottom, transparent, #000 6%, #000 94%, transparent)",
  maskComposite: "intersect",
  WebkitMaskComposite: "source-in",
} as const;

const STEPS = [
  ["Upload", "Add the tender as a PDF, and your draft bid if you have one."],
  ["See where you stand", "With your bid, you get a clear answer: ready to submit or not, plus a readiness score out of 100. With the tender alone, you get a checklist of every requirement."],
  ["Fix what matters first", "First the issues that could get your bid excluded. Then where your draft could score higher."],
];

export default async function Home() {
  const cases = await listCases();
  return (
    <main>
      {/* The hero picture's background is #f0f4f7; the section uses the same colour so the picture has no edge. */}
      <section className="border-b border-slate-200 bg-[#f0f4f7]">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-4 py-14 sm:py-20 md:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)]">
          <div>
          <p className="text-sm font-semibold tracking-wide text-brand-600 uppercase">For EU public tenders</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-bold tracking-tight text-brand-900 sm:text-5xl md:text-4xl lg:text-5xl">
            Your edge for winning public tenders.
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-slate-600">
            Winning starts with not losing on a technicality. Bid Expert checks your bid against every requirement in
            the tender, so one missing document does not cost you the contract. It also shows where your
            answers could score higher, so the bid you submit is stronger than the draft you started with.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link href="/review" className="rounded-md bg-brand-700 px-6 py-3 font-semibold text-white shadow-sm hover:bg-brand-800">
              Check your bid →
            </Link>
            {cases.some((c) => c.hasResult) && (
              <Link href={`/case/${cases.find((c) => c.hasResult)!.id}`} className="font-medium text-brand-700 underline-offset-4 hover:underline">
                See a sample result
              </Link>
            )}
          </div>
          <TrustBadges className="mt-8" codeRequired={accessCodeRequired()} />
          </div>
          {/* Two layers: the paper stack, and the magnifier that glides over it and settles on the red line.
              The motion lives in globals.css (.hero-magnifier) and stops for people who reduce motion. */}
          <div aria-hidden="true" className="relative mx-auto aspect-[1200/984] w-full max-w-sm select-none md:max-w-none" style={HERO_FADE}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/visuals/hero-stack.jpg" alt="" width={1200} height={984} className="absolute inset-0 h-full w-full" />
            <div className="hero-magnifier">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/visuals/hero-magnifier.png" alt="" width={710} height={734} className="h-full w-full" />
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-4 py-12">
        <h2 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">How it works</h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{i + 1}</div>
              <div className="mt-3 font-semibold text-brand-900">{title}</div>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{text}</p>
            </li>
          ))}
        </ol>

        {cases.length > 0 && (
          <section className="mt-14">
            <h2 className="text-xl font-semibold text-brand-900">How well it works</h2>
            <p className="mt-1 text-slate-600">
              We tested Bid Expert on a sample tender and a bid with mistakes we added on purpose. Then we counted how many it found.
            </p>
            <ul className="mt-4 space-y-3">
              {cases.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div>
                    <div className="font-semibold text-brand-900">{c.title}</div>
                    <div className="text-sm text-slate-500">{c.buyer}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    {c.hasResult && <Link className="text-sm font-medium text-brand-700 underline-offset-4 hover:underline" href={`/case/${c.id}`}>See the test results →</Link>}
                    {replayEnabled() && <RunButton caseId={c.id} label={c.hasResult ? "Run the test again" : "Run the test"} />}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
