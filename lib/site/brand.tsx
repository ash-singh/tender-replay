// Shared by the share image and the app icons, which are drawn with next/og (no Tailwind there).

export const SITE = {
  name: "Bid Expert",
  tagline: "Your edge for winning public tenders.",
  description:
    "Winning starts with not losing on a technicality. Bid Expert checks your bid against every requirement in the tender before you submit.",
  // Colours from app/design-tokens.css, for next/og pictures that cannot read CSS.
  accent: "#0040dc",
  ink: "#111112",
  muted: "#686a6e",
  surface: "#f3f4f5",
  themeColor: "#ffffff",
};

/** Public address of the site, for absolute share links. Set NEXT_PUBLIC_SITE_URL when deployed. */
export function siteUrl(): URL {
  const url = process.env.NEXT_PUBLIC_SITE_URL
    || (process.env.RAILWAY_PUBLIC_DOMAIN && `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`)
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`)
    || "http://localhost:3000";
  return new URL(url);
}

/** The logo mark as an <svg> for next/og. */
export function Mark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <rect x="4" y="2" width="22" height="28" rx="3" fill={SITE.accent} />
      <path d="M9 9h12M9 13.5h8" stroke="#b3c6f4" strokeWidth="2" strokeLinecap="round" />
      <circle cx="22" cy="22" r="7.5" fill="#ffffff" />
      <circle cx="22" cy="22" r="6" fill="#059669" />
      <path d="M19.2 22.1l1.9 1.9 3.8-3.9" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
