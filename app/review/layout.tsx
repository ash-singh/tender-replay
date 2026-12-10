import type { Metadata } from "next";

// The review form is a client component, so the page title is set here.
export const metadata: Metadata = {
  title: "Check your bid",
  description: "Upload the tender and your draft bid. See what could get your bid excluded and where it could score higher, before you submit.",
  alternates: { canonical: "/review" },
};

export default function ReviewLayout({ children }: { children: React.ReactNode }) {
  return children;
}
