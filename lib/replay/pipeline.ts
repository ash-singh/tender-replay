import { existsSync } from "node:fs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { loadPages } from "./ingest";
import { extractRequirements } from "./extract";
import { checkBid } from "./check";
import { computeScore, matchIssues } from "./score";
import { AnswerKey, HumanReview, type CaseMeta, type RunResult } from "./schemas";

export const CASES_DIR = path.join(process.cwd(), "data", "cases");
export const RESULTS_DIR = path.join(process.cwd(), "results");

function findDoc(dir: string, base: string): string {
  for (const ext of [".pdf", ".md", ".txt"]) {
    const p = path.join(dir, base + ext);
    if (existsSync(p)) return p;
  }
  throw new Error(`No ${base}.pdf/.md/.txt in ${dir}`);
}
const readJson = async (p: string) => JSON.parse(await readFile(p, "utf8"));

export async function runCase(caseId: string, log: (s: string) => void = console.log): Promise<RunResult> {
  const dir = path.join(CASES_DIR, caseId);
  const meta: CaseMeta = await readJson(path.join(dir, "meta.json"));
  const t0 = Date.now();
  const tender = await loadPages(findDoc(dir, "tender"));
  const bid = await loadPages(findDoc(dir, "bid"));
  log(`Loaded tender (${tender.length} p) + bid (${bid.length} p)`);

  // BLIND phase: no answer key in scope.
  const requirements = await extractRequirements(tender);
  log(`Extracted ${requirements.length} requirements`);
  const findings = await checkBid(requirements, bid);
  log(`Checked bid: ${findings.filter((f) => f.status !== "met").length} flags`);
  const aiMinutes = (Date.now() - t0) / 60000;

  // SCORING phase: answer key loaded only now.
  const answerKey = AnswerKey.parse(await readJson(path.join(dir, "answer_key.json")));
  const hrPath = path.join(dir, "human_review.json");
  const humanReview = existsSync(hrPath) ? HumanReview.parse(await readJson(hrPath)) : null;
  const matches = await matchIssues(findings, requirements, answerKey);
  const scorecard = computeScore({ findings, key: answerKey, matches, human: humanReview, pages: tender.length + bid.length, aiMinutes });
  log(`Recall ${scorecard.recall.toFixed(2)} | Precision ${scorecard.precision.toFixed(2)}`);

  const result: RunResult = {
    caseId, meta, ranAt: new Date().toISOString(), tenderPages: tender.length, bidPages: bid.length,
    requirements, findings, answerKey, humanReview, scorecard,
  };
  await mkdir(RESULTS_DIR, { recursive: true });
  await writeFile(path.join(RESULTS_DIR, `${caseId}.json`), JSON.stringify(result, null, 2));
  return result;
}
