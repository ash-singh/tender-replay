const BADGES = [
  ["M12 3l7 3v5c0 4.5-3 8.3-7 9.5C8 19.3 5 15.5 5 11V6l7-3z", "We keep no copy of your files"],
  ["M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4", "Every finding shows its tender page"],
  ["M8 11V8a4 4 0 118 0v3M6 11h12v9H6z", "Access by code only"],
] as const;

const CODE_BADGE = BADGES[2][1];

/** Small reassurance badges, shown near the call to action and the upload form.
 *  The access-code badge shows only while the code is on (ACCESS_CODE_REQUIRED), so the page never claims it falsely. */
export function TrustBadges({ className = "", codeRequired }: { className?: string; codeRequired: boolean }) {
  return (
    <ul className={`flex flex-wrap gap-2 ${className}`}>
      {BADGES.filter(([, text]) => codeRequired || text !== CODE_BADGE).map(([d, text]) => (
        <li key={text} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5 text-brand-600" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
          {text}
        </li>
      ))}
    </ul>
  );
}
