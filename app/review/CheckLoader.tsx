import { loaderMessage } from "./loaderMessage";

// Line lengths in px on a 64 px-wide page.
const LINES = [58, 48, 54, 40, 56, 46, 34];

/** While the check runs: the start page's magnifier scans a page, and a message says what the check does.
 * The motion lives in globals.css (.check-loader-*) and stops for people who reduce motion. */
export default function CheckLoader({ elapsed, hasBid }: { elapsed: number; hasBid: boolean }) {
  const message = loaderMessage(elapsed, hasBid);
  return (
    <div className="flex w-full items-center gap-5 rounded-lg border border-brand-100 bg-brand-50/60 p-4 dark:border-slate-700 dark:bg-slate-800/60">
      <div className="check-loader-page" aria-hidden="true">
        {LINES.map((w, i) => (
          <span key={i} className="check-loader-line" style={{ width: w, animationDelay: `${i * 0.6}s` }} />
        ))}
        {/* eslint-disable-next-line @next/next/no-img-element -- static decoration, as on the start page */}
        <img src="/visuals/hero-magnifier.png" alt="" width={710} height={734} className="check-loader-glass" />
      </div>
      <div className="min-w-0">
        <p role="status" aria-live="polite" className="font-semibold text-brand-900 dark:text-slate-100">{message}</p>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {elapsed}s · usually 30–90 s · Keep this page open.
        </p>
      </div>
    </div>
  );
}
