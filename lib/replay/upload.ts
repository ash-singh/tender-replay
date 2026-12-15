// Imported by the /review client page and by the server: keep it free of node-only imports.

/** Largest upload the server accepts, per file. */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Free checks (no access code, ACCESS_CODE_REQUIRED=false): smaller files and a few checks per visitor per day.
 *  Kept here so the form can show the same numbers the server enforces. Cost grows with bid pages times
 *  requirement batches, so the page caps are what keep one free check cheap. */
export const FREE_LIMITS = {
  maxBytes: 5 * 1024 * 1024, maxTenderPages: 40, maxBidPages: 25, maxOcrPages: 5, maxMarkPages: 5,
  perVisitorPerDay: 3, perDay: 30,
};

type FileLike = { name: string; type: string; size: number };

/** Why this file can't be uploaded, or null when it can. Checked in the browser so a wrong file is turned away
 *  before a slow upload; the server checks again. */
export function checkPdf(file: FileLike): string | null {
  const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!pdf) return `${file.name} isn't a PDF. Word file? Save it as PDF first.`;
  if (file.size > MAX_UPLOAD_BYTES) return `${file.name} is over ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`;
  return null;
}

export function fileSize(bytes: number): string {
  const mb = bytes / 1024 / 1024;
  return mb >= 1 ? `${Math.round(mb * 10) / 10} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
