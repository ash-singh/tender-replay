import type { Metadata, Viewport } from "next";
import { SITE, siteUrl } from "@/lib/site/brand";
import { Inter, Geist_Mono } from "next/font/google";
import Link from "next/link";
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
  return (
    <html lang="en">
      <body className={`${inter.variable} ${geistMono.variable} flex min-h-screen flex-col antialiased`}>
        <header className="no-print border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight text-brand-900">
              <Logo />
              <span className="text-lg">Bid Expert</span>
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
          </div>
        </footer>
      </body>
    </html>
  );
}
