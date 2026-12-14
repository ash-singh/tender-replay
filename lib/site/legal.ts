// Contact details for the Impressum and the privacy page. They come from env so no personal
// data lands in this public repo. Unset values show as clear placeholders on the page.

export const PROTOTYPE_LABEL = "Prototype · 2nd place, Claude Impact Lab Munich · Dec 2026";

export type LegalContact = { name: string; address: string[]; email: string; complete: boolean };

const PLACEHOLDER = {
  name: "[Name: set IMPRESSUM_NAME]",
  address: "[Postal address: set IMPRESSUM_ADDRESS]",
  email: "[Email: set IMPRESSUM_EMAIL]",
};

/** IMPRESSUM_ADDRESS takes lines separated by "|" or "\n", e.g. "Musterstr. 1|80331 München". */
export function legalContact(env: Record<string, string | undefined> = process.env): LegalContact {
  const name = env.IMPRESSUM_NAME?.trim();
  const address = (env.IMPRESSUM_ADDRESS ?? "").split(/\||\\n|\n/).map((l) => l.trim()).filter(Boolean);
  const email = env.IMPRESSUM_EMAIL?.trim();
  return {
    name: name || PLACEHOLDER.name,
    address: address.length ? address : [PLACEHOLDER.address],
    email: email || PLACEHOLDER.email,
    complete: Boolean(name && address.length && email),
  };
}

/** Cloudflare Web Analytics site token. No token, no script: nothing is tracked. */
export function analyticsToken(env: Record<string, string | undefined> = process.env): string | null {
  const t = env.CF_WEB_ANALYTICS_TOKEN?.trim();
  return t && /^[A-Za-z0-9]+$/.test(t) ? t : null;
}
