/** Download a tender PDF from a public link. Bytes stay in memory; nothing is stored. */

export type FetchDeps = {
  fetchImpl?: typeof fetch;
  lookup?: (host: string) => Promise<string[]>;
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
};

export class LinkError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function fetchPdf(url: string, { fetchImpl = fetch }: FetchDeps = {}): Promise<Uint8Array> {
  const res = await fetchImpl(url);
  return new Uint8Array(await res.arrayBuffer());
}
