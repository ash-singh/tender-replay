import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { withDiskCache } from "../lib/replay/llm";
import { fakeLlm } from "./helpers";

const req = { model: "m", system: "s", user: "Tender pages: x", schema: z.object({ requirements: z.array(z.unknown()) }) };

describe("withDiskCache", () => {
  it("serves a repeat request from disk without calling Claude again", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "cache-"));
    const { llm, calls } = fakeLlm();
    const cached = withDiskCache(llm, dir);
    const first = await cached(req);
    const second = await cached(req);
    expect(second).toEqual(first);
    expect(calls).toHaveLength(1);
    expect(await readdir(dir)).toHaveLength(1);
  });
});
