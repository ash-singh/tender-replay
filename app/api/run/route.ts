import { handleRun } from "@/lib/replay/run";

export const runtime = "nodejs";
export const maxDuration = 300;

export const POST = (req: Request) => handleRun(req);
