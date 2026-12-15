import type { Metadata } from "next";
import { analyticsToken, legalContact } from "@/lib/site/legal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Datenschutz" };

const H2 = ({ children }: { children: React.ReactNode }) => (
  <h2 className="mb-2 mt-8 font-semibold text-brand-900">{children}</h2>
);

export default function DatenschutzPage() {
  const c = legalContact();
  const analytics = analyticsToken() !== null;
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 text-sm leading-relaxed text-slate-700">
      <h1 className="mb-6 text-2xl font-semibold text-brand-900">Datenschutzerklärung</h1>

      <H2>1. Verantwortlicher</H2>
      <p>{c.name}, {c.address.join(", ")}, E-Mail: {c.email}</p>

      <H2>2. Hochgeladene Dokumente</H2>
      <p>
        Wenn Sie eine Ausschreibung und optional ein Angebot hochladen, wird der Text der PDF-Dateien an die
        Claude API von Anthropic PBC (USA) gesendet, um die Prüfung durchzuführen. Gescannte Seiten werden dafür
        als Bild übermittelt. Wir speichern die Dateien und das Ergebnis nicht: Sie werden im Arbeitsspeicher
        verarbeitet und nach der Antwort verworfen. Anthropic verarbeitet die Daten nach seinen eigenen
        Bedingungen für die API. Laden Sie keine Unterlagen hoch, deren Weitergabe Sie nicht verantworten können.
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Durchführung der von Ihnen angeforderten Prüfung).
      </p>

      <H2>3. Hosting und Server-Logs</H2>
      <p>
        Die Seite läuft bei Railway Corporation (USA). Beim Aufruf werden technisch notwendige Daten wie
        IP-Adresse, Zeitpunkt und aufgerufene Adresse in Server-Logs verarbeitet. Für jede Prüfung protokollieren
        wir nur Zahlen (Seitenzahl, Anzahl Anforderungen, Dauer), keine Dateinamen oder Inhalte.
        Für kostenlose Prüfungen ohne Zugangscode halten wir Ihre IP-Adresse bis zu 24 Stunden nur im Arbeitsspeicher,
        um die Zahl der Prüfungen pro Besucher zu begrenzen; sie wird dafür nicht dauerhaft gespeichert oder weitergegeben.
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (sicherer Betrieb der Seite).
      </p>

      <H2>4. Reichweitenmessung</H2>
      {analytics ? (
        <p>
          Wir nutzen Cloudflare Web Analytics (Cloudflare, Inc., USA). Es setzt keine Cookies und speichert
          nichts auf Ihrem Gerät; erfasst werden aufgerufene Seiten, Herkunftsseite, Browser und Land.
          Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (Verständnis, wie die Seite genutzt wird).
        </p>
      ) : (
        <p>Wir setzen keine Reichweitenmessung und keine Cookies ein.</p>
      )}

      <H2>5. Übermittlung in die USA</H2>
      <p>
        Anthropic, Railway und Cloudflare sitzen in den USA. Die Übermittlung erfolgt auf Grundlage eines
        Angemessenheitsbeschlusses der EU-Kommission oder von Standardvertragsklauseln, soweit der jeweilige
        Anbieter diese bereitstellt.
      </p>

      <H2>6. Ihre Rechte</H2>
      <p>
        Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung,
        Datenübertragbarkeit und Widerspruch (Art. 15 bis 21 DSGVO). Sie können sich außerdem bei einer
        Datenschutz-Aufsichtsbehörde beschweren, zum Beispiel beim Bayerischen Landesamt für Datenschutzaufsicht.
      </p>
    </main>
  );
}
