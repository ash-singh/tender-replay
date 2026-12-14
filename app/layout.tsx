import type { Metadata, Viewport } from "next";
import { SITE, siteUrl } from "@/lib/site/brand";
import { Inter, Geist_Mono } from "next/font/google";
import Link from "next/link";
import Script from "next/script";
import { analyticsToken, PROTOTYPE_LABEL } from "@/lib/site/legal";
import { Logo } from "./Logo";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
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

export const viewport: Viewport = { themeColor: SITE.navy };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const token = analyticsToken();
  return (
    <html lang="en">
      <body className={`${inter.variable} ${geistMono.variable} flex min-h-screen flex-col antialiased`}>
        <header className="no-print border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight text-brand-900">
              <Logo />
              <span className="text-lg">Bid Expert</span>
              <span className="hidden rounded-full border border-slate-300 px-2 py-0.5 text-[11px] font-normal text-slate-500 sm:inline">
                {PROTOTYPE_LABEL}
              </span>
            </Link>
            <Link href="/review"
              className="rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-800">
              Check your bid
            </Link>
          </div>
        </header>
        <div className="flex-1">{children}</div>
        <footer className="no-print border-t border-slate-200 bg-white">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-slate-500">
            <span>© Bid Expert · Your edge for winning public tenders</span>
            <span>Your files are used for the check only. We keep no copy.</span>
            <nav className="flex gap-4">
              <Link href="/impressum" className="hover:text-slate-700">Impressum</Link>
              <Link href="/datenschutz" className="hover:text-slate-700">Datenschutz</Link>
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
