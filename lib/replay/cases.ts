import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { CASES_DIR, RESULTS_DIR } from "./pipeline";
import { normaliseRequirement, type CaseMeta, type RunResult } from "./schemas";

export async function listCases(): Promise<(CaseMeta & { hasResult: boolean })[]> {
  const ids = (await readdir(CASES_DIR, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  return Promise.all(ids.map(async (id) => ({
    ...(JSON.parse(await readFile(path.join(CASES_DIR, id, "meta.json"), "utf8")) as CaseMeta),
    id, hasResult: existsSync(path.join(RESULTS_DIR, `${id}.json`)),
  })));
}

export async function loadResult(id: string): Promise<RunResult | null> {
  if (!/^[\w-]+$/.test(id)) return null;
  const p = path.join(RESULTS_DIR, `${id}.json`);
  if (!existsSync(p)) return null;
  const r = JSON.parse(await readFile(p, "utf8")) as RunResult;
  return { ...r, requirements: r.requirements.map(normaliseRequirement) };
}
