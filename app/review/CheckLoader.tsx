import { loaderMessage } from "./loaderMessage";

// Line lengths in px on a 72 px-wide text area.
const LINES = [72, 58, 66, 48, 70, 56, 40];

/** While the check runs: the start page's magnifier scans a page, and a message says what the check does.
 * The motion lives in globals.css (.check-loader-*) and stops for people who reduce motion. */
export default function CheckLoader({ elapsed, hasBid }: { elapsed: number; hasBid: boolean }) {
  const message = loaderMessage(elapsed, hasBid);
  return (
    <div className="flex w-full items-center gap-5 rounded-lg border border-brand-100 bg-brand-50/60 p-4 dark:border-slate-700 dark:bg-slate-800/60">
      <div className="check-loader-page" aria-hidden="true">
        {LINES.map((w, i) => (
          <span key={i} className="check-loader-line" style={{ width: w, animationDelay: `${i * 0.45}s` }} />
        ))}
        {/* eslint-disable-next-line @next/next/no-img-element -- static decoration, as on the start page */}
        <img src="/visuals/hero-magnifier.png" alt="" width={710} height={734} className="check-loader-glass" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-brand-700 dark:text-slate-400">What the check does:</p>
        <p role="status" aria-live="polite" className="text-lg font-semibold text-brand-900 dark:text-slate-100">{message}</p>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {elapsed}s · This usually takes 30 to 90 seconds. Please keep this page open.
        </p>
      </div>
    </div>
  );
}
