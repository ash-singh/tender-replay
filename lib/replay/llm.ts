import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

export const FAST_MODEL = "claude-sonnet-5-5";
export const JUDGE_MODEL = "claude-opus-5-5";

export type CallJson = <T extends z.ZodType>(opts: {
  model: string; system: string; user: string; schema: T; maxTokens?: number;
}) => Promise<z.infer<T>>;

const CACHE_DIR = path.join(process.cwd(), ".cache");
let client: Anthropic | null = null;

/** Disk-cache key: model, prompts and output schema, so editing a schema never returns a stale reply. */
export function cacheKey(opts: { model: string; system: string; user: string; schema: z.ZodType }): string {
  const schema = JSON.stringify(z.toJSONSchema(opts.schema));
  return createHash("sha256").update(JSON.stringify([opts.model, opts.system, opts.user, schema])).digest("hex");
}

/** Structured call: returns JSON validated against `schema`. Cached on disk by prompt hash. */
export async function callJson<T extends z.ZodType>(opts: {
  model: string; system: string; user: string; schema: T; maxTokens?: number;
}): Promise<z.infer<T>> {
  const key = cacheKey(opts);
  const file = path.join(CACHE_DIR, `${key}.json`);
  try {
    return opts.schema.parse(JSON.parse(await readFile(file, "utf8")));
  } catch { /* cache miss */ }

  client ??= new Anthropic();
  const stream = client.messages.stream({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 32000,
    output_config: { effort: "medium", format: zodOutputFormat(opts.schema) },
    system: opts.system,
    messages: [{ role: "user", content: opts.user }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new Error(`Model refused: ${JSON.stringify(msg.stop_details)}`);
  if (msg.stop_reason === "max_tokens") throw new Error("Output truncated (max_tokens)");
  const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const parsed = opts.schema.parse(JSON.parse(text));
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(file, JSON.stringify(parsed));
  return parsed;
}
