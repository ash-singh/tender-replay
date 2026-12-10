import { readFileSync } from "node:fs";
import path from "node:path";
import { JUDGE_MODEL, type CallJson } from "../lib/replay/llm";

export const FIXTURES = path.join(__dirname, "fixtures");

/** Fake Claude: canned replies per step, validated by the real schema. Records every prompt. */
export function fakeLlm({ skip, bothFail, groupingThrows }: { skip?: string; bothFail?: boolean; groupingThrows?: boolean } = {}) {
  const calls: { model: string; system: string; user: string }[] = [];
  const llm: CallJson = async (opts) => {
    calls.push({ model: opts.model, system: opts.system, user: opts.user });
    let reply: unknown;
    if (opts.user.startsWith("Problems:")) {
      if (groupingThrows) throw new Error("grouping failed");
      reply = { groups: [{ title: "One issue", reqIds: [...new Set(opts.user.match(/R-\d+/g))] }] };
    } else if (opts.model === JUDGE_MODEL) reply = { matches: [{ issueId: "K-01", reqId: "R-002" }] };
    else if (opts.user.startsWith("Tender pages:")) reply = { requirements: [
      { text: "Bid validity of 120 days", category: "commercial", consequence: "exclusion", sourcePage: 1, evidenceNeeded: "validity statement" },
      { text: "Public liability insurance of at least £10m", category: "eligibility", consequence: "exclusion", sourcePage: 2, evidenceNeeded: "insurance amount" },
    ] };
    else reply = { findings: [
      bothFail
        ? { reqId: "R-001", status: "missing", bidPage: null, bidEvidence: "", reason: "no validity stated" }
        : { reqId: "R-001", status: "met", bidPage: 1, bidEvidence: "valid for 120 days", reason: "ok" },
      { reqId: "R-002", status: "non_compliant", bidPage: 1, bidEvidence: "£5m", reason: "below £10m" },
    ].filter((f) => f.reqId !== skip) };
    return opts.schema.parse(reply);
  };
  return { llm, calls };
}

/** Browser-style multipart upload of fixture PDFs to the review endpoint. */
export function upload(files: { tender?: string; bid?: string }): Request {
  const form = new FormData();
  for (const [field, name] of Object.entries(files)) {
    if (!name) continue;
    const bytes = readFileSync(path.join(FIXTURES, "pdf", name));
    form.append(field, new File([bytes], name, { type: "application/pdf" }));
  }
  return new Request("http://localhost/api/review", { method: "POST", body: form });
}

/** Upload arbitrary bytes, for testing what the endpoint rejects. */
export function uploadRaw(parts: { field: string; bytes: Uint8Array<ArrayBuffer> | string; name: string }[]): Request {
  const form = new FormData();
  for (const p of parts) form.append(p.field, new File([p.bytes], p.name, { type: "application/pdf" }));
  return new Request("http://localhost/api/review", { method: "POST", body: form });
}
