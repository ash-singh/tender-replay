/** Bid Expert mark: a document with a check, in the brand navy. */
export function Logo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect x="4" y="2" width="22" height="28" rx="3" className="fill-brand-700" />
      <path d="M9 9h12M9 13.5h8" stroke="#b6cae6" strokeWidth="2" strokeLinecap="round" />
      <circle cx="22" cy="22" r="7.5" fill="#ffffff" />
      <circle cx="22" cy="22" r="6" className="fill-emerald-600" />
      <path d="M19.2 22.1l1.9 1.9 3.8-3.9" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
