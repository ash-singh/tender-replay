import type { Metadata } from "next";
import { legalContact } from "@/lib/site/legal";

// Read the contact env at request time, so changing it needs no rebuild.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Impressum" };

export default function ImpressumPage() {
  const c = legalContact();
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-sm leading-relaxed text-slate-700">
      <h1 className="mb-6 text-2xl font-semibold text-brand-900">Impressum</h1>
      <p className="mb-6">Angaben gemäß § 5 DDG</p>
      <address className="mb-6 not-italic">
        {c.name}<br />
        {c.address.map((line) => <span key={line}>{line}<br /></span>)}
      </address>
      <h2 className="mb-2 font-semibold text-brand-900">Kontakt</h2>
      <p className="mb-6">E-Mail: {c.email}</p>
      <h2 className="mb-2 font-semibold text-brand-900">Verantwortlich für den Inhalt</h2>
      <p className="mb-6">{c.name} (Anschrift wie oben)</p>
      <h2 className="mb-2 font-semibold text-brand-900">Hinweis</h2>
      <p>
        Bid Expert ist ein Prototyp, der beim Claude Impact Lab in München am 10. Dezember 2026 entstanden ist.
        Die Prüfung ist eine Hilfe und keine Rechtsberatung oder Garantie, dass ein Angebot zugelassen wird.
      </p>
    </main>
  );
}
