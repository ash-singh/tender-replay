import type { Metadata, Viewport } from "next";
import { SITE, siteUrl } from "@/lib/site/brand";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import Script from "next/script";
import { analyticsToken, PROTOTYPE_LABEL } from "@/lib/site/legal";
import { Logo } from "./Logo";
import "./globals.css";

// Geist stands in for Meta's Optimistic typeface, which is not licensed for reuse (see design-tokens.css).
const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Bid Expert", template: "%s · Bid Expert" },
  description: SITE.description,
  metadataBase: siteUrl(),
  applicationName: SITE.name,
  keywords: ["public tenders", "EU procurement", "bid compliance", "tender requirements", "bid management"],
  // One share card for the whole site; the picture comes from opengraph-image.tsx and twitter-image.tsx.
  openGraph: {
    type: "website",
    siteName: SITE.name,
    locale: "en_GB",
    url: "/",
    title: `${SITE.name}: ${SITE.tagline}`,
    description: SITE.description,
  },
  twitter: { card: "summary_large_image", title: `${SITE.name}: ${SITE.tagline}`, description: SITE.description },
};

export const viewport: Viewport = { themeColor: SITE.themeColor };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const token = analyticsToken();
  return (
    // The font variables go on <html>: design-tokens.css reads them in :root, and a variable set only on <body>
    // is undefined there, which made every `font:` shorthand that uses --ds-font-sans invalid.
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="flex min-h-screen flex-col antialiased">
        <header className="no-print border-b border-divider bg-canvas">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-(--ds-gutter)">
            <Link href="/" className="flex items-center gap-2.5 text-ink">
              <Logo />
              <span className="text-[17px] font-semibold">Bid Expert</span>
              <span className="hidden rounded-pill bg-surface px-2.5 py-0.5 text-xs font-medium text-muted sm:inline">
                {PROTOTYPE_LABEL}
              </span>
            </Link>
            <Link href="/review" className="btn-primary">
              Check your bid
            </Link>
          </div>
        </header>
        <div className="flex-1">{children}</div>
        <footer className="no-print border-t border-divider bg-canvas">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-(--ds-gutter) py-8 text-[13px] leading-5 text-muted">
            <span>© Bid Expert · Your edge for winning public tenders</span>
            <span>Your files are used for the check only. We keep no copy.</span>
            <nav className="flex gap-6">
              <Link href="/impressum" className="font-semibold text-muted hover:text-ink">Impressum</Link>
              <Link href="/datenschutz" className="font-semibold text-muted hover:text-ink">Datenschutz</Link>
            </nav>
          </div>
        </footer>
        {token && (
          <Script defer src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token })} strategy="afterInteractive" />
        )}
      </body>
    </html>
  );
}
