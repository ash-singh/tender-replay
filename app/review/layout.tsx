import type { Metadata } from "next";

// The review page is a client component, so its title is set here.
export const metadata: Metadata = { title: "Check your bid" };

export default function ReviewLayout({ children }: { children: React.ReactNode }) {
  return children;
}
