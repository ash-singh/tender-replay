import type { Metadata } from "next";

// The review form is a client component, so the page title is set here.
export const metadata: Metadata = { title: "Check your bid" };

export default function ReviewLayout({ children }: { children: React.ReactNode }) {
  return children;
}
