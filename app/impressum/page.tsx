import type { Metadata } from "next";
import { legalContact } from "@/lib/site/legal";

// Read the contact env at request time, so changing it needs no rebuild.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Impressum" };

export default function ImpressumPage() {
  const c = legalContact();
  return (
    <main className="mx-auto max-w-3xl px-(--ds-gutter) py-16 text-[15px] leading-[22px] text-muted">
      <h1 className="ds-h2 mb-8 text-ink">Impressum</h1>
      <p className="mb-6">Angaben gemäß § 5 DDG</p>
      <address className="mb-6 not-italic">
        {c.name}<br />
        {c.address.map((line) => <span key={line}>{line}<br /></span>)}
      </address>
      <h2 className="mb-2 text-[17px] font-semibold text-ink">Kontakt</h2>
      <p className="mb-6">E-Mail: {c.email}</p>
      <h2 className="mb-2 text-[17px] font-semibold text-ink">Verantwortlich für den Inhalt</h2>
      <p className="mb-6">{c.name} (Anschrift wie oben)</p>
      <h2 className="mb-2 text-[17px] font-semibold text-ink">Hinweis</h2>
      <p>
        Bid Expert ist ein Prototyp, der beim Claude Impact Lab in München am 10. Dezember 2026 entstanden ist.
        Die Prüfung ist eine Hilfe und keine Rechtsberatung oder Garantie, dass ein Angebot zugelassen wird.
      </p>
    </main>
  );
}
