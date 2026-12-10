import { runCase } from "./pipeline";

const isProduction = () => process.env.NODE_ENV === "production";

/** Replay runs are off when deployed; pages use this to hide the run button. */
export const replayEnabled = (production = isProduction()): boolean => !production;

/** Replay run (demo cases). Switched off when deployed: it has no access code, and the committed
 *  results/*.json already show the scorecard. Run replays locally. */
export async function handleRun(
  req: Request,
  { production = isProduction(), run = runCase }: {
    production?: boolean; run?: (caseId: string) => Promise<{ scorecard: unknown }>;
  } = {},
): Promise<Response> {
  if (!replayEnabled(production)) return Response.json({ error: "Live replay runs are off on the hosted app. Run them locally." }, { status: 403 });
  const { caseId } = (await req.json()) as { caseId?: string };
  if (!caseId || !/^[\w-]+$/.test(caseId)) return Response.json({ error: "bad caseId" }, { status: 400 });
  try {
    const r = await run(caseId);
    return Response.json({ ok: true, scorecard: r.scorecard });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 500 });
  }
}
