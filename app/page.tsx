import type { Metadata } from "next";
import Link from "next/link";
import { listCases } from "@/lib/replay/cases";
import { replayEnabled } from "@/lib/replay/run";
import { accessCodeRequired } from "@/lib/replay/review";
import { RunButton } from "./RunButton";
import { TrustBadges } from "./TrustBadges";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: "Bid Expert · Your edge for winning public tenders" }, alternates: { canonical: "/" } };

// Fade the picture's edges into its tile, so no rectangle shows where the JPEG background differs slightly.
const HERO_FADE = {
  maskImage: "linear-gradient(to right, transparent, #000 6%, #000 94%, transparent), linear-gradient(to bottom, transparent, #000 6%, #000 94%, transparent)",
  maskComposite: "intersect",
  WebkitMaskComposite: "source-in",
} as const;

const STEPS = [
  ["Upload", "Add the tender as a PDF, and your draft bid if you have one."],
  ["See where you stand", "With your bid, you get a clear answer: ready to submit or not, plus a readiness score out of 100. With the tender alone, you get a checklist of every requirement."],
  ["Fix what matters first", "First the issues that could get your bid excluded. Then what could cost you points."],
];

export default async function Home() {
  const cases = await listCases();
  return (
    <main>
      <section className="relative overflow-hidden">
        <div className="ds-wash" aria-hidden="true" />
        <div className="relative mx-auto max-w-[925px] px-(--ds-gutter) pt-16 pb-16 text-center sm:pt-24">
          <p className="ds-eyebrow uppercase">For EU public tenders</p>
          <h1 className="ds-display mt-4 text-ink">Your edge for winning public tenders.</h1>
          <p className="ds-lead mx-auto mt-6 max-w-2xl text-ink/80">
            Winning starts with not losing on a technicality. Bid Expert checks your bid against every requirement in
            the tender, so one missing document does not cost you the contract. It also flags what could
            cost you points, so you can fix it before you submit.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
            <Link href="/review" className="btn-primary">
              Check your bid →
            </Link>
            {cases.some((c) => c.hasResult) && (
              <Link href={`/case/${cases.find((c) => c.hasResult)!.id}`} className="link">
                See a sample result ↗
              </Link>
            )}
          </div>
          <TrustBadges className="mt-8 justify-center" codeRequired={accessCodeRequired()} />
        </div>
        {/* Two layers: the paper stack, and the magnifier resting on the red line (globals.css, .hero-magnifier).
            The picture's background is #f0f4f7, so its tile uses the same colour and shows no edge. */}
        <div className="relative mx-auto max-w-3xl px-(--ds-gutter) pb-16">
          <div aria-hidden="true" className="overflow-hidden rounded-media bg-[#f0f4f7] px-[8%] py-[4%]">
            <div className="relative mx-auto aspect-[1200/984] w-full max-w-xl select-none" style={HERO_FADE}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/visuals/hero-stack.jpg" alt="" width={1200} height={984} className="absolute inset-0 h-full w-full" />
              <div className="hero-magnifier">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/visuals/hero-magnifier.png" alt="" width={710} height={734} className="h-full w-full" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-(--ds-gutter) py-16">
        <h2 className="ds-h2 text-ink">How it works</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="ds-card p-8">
              <p className="ds-eyebrow uppercase">Step {i + 1}</p>
              <h3 className="ds-card-title mt-3 text-ink">{title}</h3>
              <p className="ds-body mt-3">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {cases.length > 0 && (
        <section className="mx-auto max-w-6xl px-(--ds-gutter) pb-16">
          <h2 className="ds-h2 text-ink">How well it works</h2>
          <p className="ds-lead mt-4 max-w-3xl text-muted">
            We tested Bid Expert on a sample tender and a bid with mistakes we added on purpose. Then we counted how many it found.
          </p>
          <ul className="mt-8 space-y-4">
            {cases.map((c) => (
              <li key={c.id} className="ds-card flex flex-wrap items-center justify-between gap-6 p-8">
                <div>
                  <h3 className="ds-card-title text-ink">{c.title}</h3>
                  <p className="ds-body mt-1">{c.buyer}</p>
                </div>
                <div className="flex flex-wrap items-center gap-6">
                  {c.hasResult && <Link className="link" href={`/case/${c.id}`}>See the test results ↗</Link>}
                  {replayEnabled() && <RunButton caseId={c.id} label={c.hasResult ? "Run the test again" : "Run the test"} />}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
