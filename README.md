# Bid Expert

Built in one day at the Claude Impact Lab in Munich on 10 Dec 2026, where it won 2nd place. This is the prototype from that day.

**Problem:** Tenders run to hundreds of pages. Missing one requirement can get a bid excluded, and small firms often don't bid at all.

**Bid Expert** checks a draft bid against the tender before you submit. A bidder uploads the tender and their draft bid and gets a **verdict** with **Bid readiness NN/100**, then the issues to fix, grouped under:
- **Could get your bid thrown out**: issues that could exclude you.
- **Will cost you points**: issues that only cost points.

Bid readiness is computed in code, never by the AI: `round(100 × (met + 0.5 × partial) / checked)`, capped at 49 while any issue could exclude you. The draft bid is optional; with the tender alone you get its requirement checklist.

Live: **https://vergabeready.com** (also https://demo.vergabeready.com; Railway URL https://web-production-ccbdc29d.up.railway.app). If the access code is switched on, ask the team for it.

> The code still says "replay" internally (repo, package, `lib/replay/`, Railway project), after the product's earlier name, Tender Replay.

## How it works
1. **Ingest:** tender + bid (PDF, or `.md` with `---page---` separators for test cases; scanned pages are OCR'd, see below) → page-tagged text.
2. **Extract (blind):** Claude Sonnet 5.5 lists the tender's requirements (eligibility, documents, format, technical, commercial, deadlines) with source pages, and whether missing each one could exclude you or costs points.
3. **Check (blind):** each requirement → `met | partial | missing | non_compliant | unverifiable`, with a verbatim quote from the bid.
4. **Group and verdict:** problems are grouped into issues, sorted into "could exclude you" and "costs points", and the verdict and bid readiness are computed in code.

Structured output uses the Claude API's `output_config.format` with zod schemas (`lib/replay/schemas.ts`). Uploaded bids are read in memory and never stored or cached.

## Architecture
One Next.js server (App Router, Node runtime) on Railway. No database: uploads stay in memory, caps are counted in memory, and only the accuracy run writes to disk.

```mermaid
flowchart LR
    subgraph Browser
        RF["/review<br/>ReviewForm"]
        HP["/ and /case/[id]<br/>accuracy results"]
    end

    subgraph Server["Next.js server (Railway)"]
        direction TB
        RV["POST /api/review<br/>review.ts"]
        GATE{"access code<br/>size and page limits<br/>hourly + free caps"}
        ING["ingest.ts<br/>PDF → page-tagged text"]
        OCR["ocr.ts<br/>scanned pages, signatures"]
        subgraph Blind["runBlind (pipeline.ts)"]
            EX["extract.ts<br/>tender → requirements"]
            CK["check.ts<br/>bid → findings + quotes"]
        end
        GR["group.ts<br/>findings → issues"]
        RUN["POST /api/run<br/>run.ts (local only)"]
        SC["score.ts<br/>match vs answer key"]
    end

    subgraph Claude["Claude API (ANTHROPIC_API_KEY)"]
        S["Sonnet 5.5<br/>OCR, extract, check, group"]
        O["Opus 5.5<br/>judge (scoring)"]
    end

    subgraph Disk
        CASES["data/cases/*<br/>tender, bid, answer_key"]
        RES["results/*.json"]
        CACHE[".cache/<br/>LLM + OCR replies"]
    end

    RF -- "tender + draft bid (PDF)" --> RV --> GATE --> ING --> OCR --> EX --> CK --> GR
    GR -- "requirements, findings, groups" --> RF
    RF -. "verdict + readiness<br/>computed in browser (summary.ts)" .-> RF

    RUN --> CASES
    RUN --> Blind
    Blind --> SC --> RES
    RES --> HP

    OCR & EX & CK & GR --> S
    SC --> O
    RUN -. "cached calls" .-> CACHE
```

- **Bid check** (`/review`): access and caps are checked before any Claude call, so a refused upload costs nothing. Nothing is stored or cached.
- **Accuracy run** (`/api/run`, `scripts/run.ts`): same blind pipeline over a test case, then the answer key is loaded and Opus scores the result. Off on the hosted app.
- **Verdict and readiness**: computed in code (`lib/replay/summary.ts`), never by Claude.
- **Errors**: spend limit or no credit → 503 "paused, budget used up"; any other Claude failure → 502.


## How we test it: "How accurate the AI was"
The same pipeline runs blind over a test case whose flaws we already know, then is scored against them. Only after the check is `answer_key.json` loaded: Claude Opus 5.5 matches the issues raised to the known flaws → caught, missed, false alarms (precision, recall, F1), plus hours saved and a human-review baseline. These replay runs are cached in `.cache/` so re-runs are instant.

- `demo-grounds-maintenance`: a **synthetic** tender and bid with 8 planted flaws (fictional buyer and bidder).

## Scanned pages (OCR)
A page with under 50 letters of text (page-number stamps ignored) but an image, or many drawn paths, is treated as a scan. Each one is sent on its own, as a one-page PDF, to Claude Sonnet 5.5 for a verbatim transcription that also marks `[signature present]`, `[signature line empty]`, `[stamp/seal present]` and handwriting. Up to 4 at a time and at most 80 per document; the text is tagged `[OCR page N]` and keeps its page number. Pages over the cap, or whose OCR fails, are marked unreadable, and requirements whose evidence is on them show under "Could not verify" with a "Page unreadable" badge, never as missing. Uploads are OCR'd only after the access code and hourly cap pass; replay runs cache OCR in `.cache/`.

Bid pages that have their own text, a signature block (whole words such as "Signature", "signed", "stamp", "podpis") and an image are also shown to Claude, which reports only signature, empty-signature-line and stamp markers (at most 60 pages; never the tender). The page keeps its text and gets a `[Visual check of page N]` line, so a signature pasted as an image is no longer reported as missing.

Check what a PDF gives: `npx tsx --env-file=.env.local scripts/ocr-check.ts <file.pdf>` (add `--dry` to list scanned pages without calling Claude).

## Run
```bash
npm install
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env.local   # your key from console.anthropic.com
npm run dev                  # UI at http://localhost:3000; check a bid at /review (no access code needed locally)
npx tsx --env-file=.env.local scripts/run.ts demo-grounds-maintenance   # accuracy run (CLI) → results/<case>.json
npx vitest run               # tests (no API key needed)
```
Committed `results/*.json` let the UI show "How accurate the AI was" without an API key.

## Deploy (Railway)
Runs as one long-lived Node server (`npm run build`, then `npm start`), which the upload limits, the in-memory hourly cap and the disk cache rely on. Not suited to Vercel as is: 4.5 MB request limit, read-only disk, in-memory cap not shared between instances.
1. New project → Deploy from GitHub repo → `ash-singh/tender-replay`.
2. Variables: `ANTHROPIC_API_KEY`, and `ACCESS_CODE` (a long shared code; bid checks are refused without it). To switch the code off, set `ACCESS_CODE_REQUIRED=false`: anyone can then run a free check (up to 40 tender pages, 25 bid pages, 5 MB per file, 5 scanned pages read; 3 per visitor IP and 30 for the whole app per day, see `FREE_LIMITS` in `lib/replay/upload.ts`), and the code, typed in the now optional field, lifts those limits. Remove the variable (or set it to `true`) to require the code again.
3. Settings → Networking → Generate domain.
4. Optional variables for the public demo:
   - `IMPRESSUM_NAME`, `IMPRESSUM_ADDRESS` (lines separated by `|`), `IMPRESSUM_EMAIL`: shown on `/impressum` and `/datenschutz`. Kept out of the repo on purpose; until set, the pages show placeholders.
   - `CF_WEB_ANALYTICS_TOKEN`: the site token from Cloudflare Web Analytics (cookie-free). Without it no analytics script loads. Read at build time, so redeploy after setting it.
   - Each check writes one JSON line (`"event":"check"`, page and requirement counts, duration) to the logs, with no file names or content.
Set a spend limit in the Claude Console too (a workspace of its own for this app's key): it is the only cap that survives restarts. When it is reached, checks show a "paused, budget used up" message instead of a generic failure. "Run replay" (the accuracy run) is off on the hosted app; run it locally.

### Rotate the Claude API key
When the key expires or is revoked, checks fail with "The review failed" and the logs show `401 authentication_error`.
1. [Claude Console](https://console.anthropic.com/settings/keys) → this app's workspace → Create Key. Copy it (shown once).
2. Railway → service → Variables → set `ANTHROPIC_API_KEY` to the new key. Railway redeploys on save; if not, Deployments → Redeploy.
3. Locally, update `ANTHROPIC_API_KEY` in `.env.local` and restart `npm run dev`.
4. Run one check on the live app, then delete the old key in the Console.

A "paused, budget used up" message is not a key problem: raise the workspace spend limit or add credit instead.

Limits: 25 MB per file, 300 tender pages, 150 bid pages, 30 bid checks per hour for the whole app. Free checks (code switched off) have the smaller limits above. The caps are counted in memory: exact on one instance, reset on every deploy.

## Add a test case
`data/cases/<id>/` with `tender.pdf|md`, `bid.pdf|md`, `meta.json`, `answer_key.json`, optional `human_review.json`. Schemas in `lib/replay/schemas.ts`.

## Results
| Case | Requirements | Recall | Precision | Human recall | Hours saved |
|---|---|---|---|---|---|
| _fill after runs_ | | | | | |

## License
MIT. See [LICENSE](LICENSE).
