import path from "node:path";
import { runCase } from "../lib/replay/pipeline";

const arg = process.argv[2];
if (!arg) { console.error("Usage: npx tsx scripts/run.ts <caseId | data/cases/<caseId>>"); process.exit(1); }
runCase(path.basename(arg)).then((r) => {
  const s = r.scorecard;
  console.log(JSON.stringify({ tp: s.tp, fp: s.fp, fn: s.fn, recall: s.recall, precision: s.precision, missed: s.missed, humanMissedAiCaught: s.humanMissedAiCaught }, null, 2));
}).catch((e) => { console.error(e); process.exit(1); });
