import { NextResponse } from "next/server";
import { runCase } from "@/lib/replay/pipeline";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  const { caseId } = (await req.json()) as { caseId?: string };
  if (!caseId || !/^[\w-]+$/.test(caseId)) return NextResponse.json({ error: "bad caseId" }, { status: 400 });
  try {
    const r = await runCase(caseId);
    return NextResponse.json({ ok: true, scorecard: r.scorecard });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
