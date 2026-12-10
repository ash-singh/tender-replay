import { existsSync } from "node:fs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { loadPages } from "./ingest";
import { extractRequirements } from "./extract";
import { checkBid } from "./check";
import { computeScore, matchIssues } from "./score";
import { callJson, type CallJson } from "./llm";
import { cachedClaudeOcr, type OcrPage } from "./ocr";
import { AnswerKey, HumanReview, isPlaceholderReview, type CaseMeta, type Finding, type Page, type Requirement, type RunResult } from "./schemas";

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

/** BLIND phase, shared by the replay demo and end-user uploads: never sees an answer key. */
export async function runBlind(
  tender: Page[], bid: Page[] | null, llm: CallJson, log: (s: string) => void = () => {},
): Promise<{ requirements: Requirement[]; findings: Finding[] | null }> {
  const requirements = await extractRequirements(tender, llm);
  log(`Extracted ${requirements.length} requirements`);
  if (!bid) return { requirements, findings: null };
  const findings = await checkBid(requirements, bid, llm);
  log(`Checked bid: ${findings.filter((f) => f.status !== "met").length} flags`);
  return { requirements, findings };
}

export type RunOptions = { llm?: CallJson; ocr?: OcrPage; casesDir?: string; resultsDir?: string };

export async function runCase(
  caseId: string, log: (s: string) => void = console.log,
  { llm = callJson, ocr = cachedClaudeOcr, casesDir = CASES_DIR, resultsDir = RESULTS_DIR }: RunOptions = {},
): Promise<RunResult> {
  const dir = path.join(casesDir, caseId);
  const meta: CaseMeta = await readJson(path.join(dir, "meta.json"));
  const t0 = Date.now();
  const tender = await loadPages(findDoc(dir, "tender"), ocr);
  const bid = await loadPages(findDoc(dir, "bid"), ocr, true);
  log(`Loaded tender (${tender.length} p) + bid (${bid.length} p)`);

  // BLIND phase: no answer key in scope.
  const blind = await runBlind(tender, bid, llm, log);
  const { requirements } = blind;
  const findings = blind.findings!;
  const aiMinutes = (Date.now() - t0) / 60000;

  // SCORING phase: answer key loaded only now.
  const answerKey = AnswerKey.parse(await readJson(path.join(dir, "answer_key.json")));
  const hrPath = path.join(dir, "human_review.json");
  const humanReview = existsSync(hrPath) ? HumanReview.parse(await readJson(hrPath)) : null;
  const matches = await matchIssues(findings, requirements, answerKey, llm);
  const scorecard = computeScore({ findings, key: answerKey, matches, human: isPlaceholderReview(humanReview) ? null : humanReview, pages: tender.length + bid.length, aiMinutes });
  log(`Recall ${scorecard.recall.toFixed(2)} | Precision ${scorecard.precision.toFixed(2)}`);

  const result: RunResult = {
    caseId, meta, ranAt: new Date().toISOString(), tenderPages: tender.length, bidPages: bid.length,
    requirements, findings, answerKey, humanReview, scorecard,
  };
  await mkdir(resultsDir, { recursive: true });
  await writeFile(path.join(resultsDir, `${caseId}.json`), JSON.stringify(result, null, 2));
  return result;
}
