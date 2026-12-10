# Tender Replay

**Problem:** Tenders run to hundreds of pages. Missing one requirement can get a bid excluded, and small firms often don't bid at all.

**Tender Replay** runs AI *blind* over a finished tender and its bid. It builds the requirement matrix, checks the bid against it, and scores its findings against what really happened: **caught, missed, false alarms**, plus hours saved and a human-review baseline.

## How it works
1. **Ingest:** tender + bid (PDF, or `.md` with `---page---` separators; scanned pages are OCR'd, see below) → page-tagged text.
2. **Extract (blind):** Claude Sonnet 5.5 builds the requirement matrix (eligibility, documents, format, technical, commercial, deadlines) with source pages.
3. **Check (blind):** each requirement → `met | partial | missing | non_compliant`, with a verbatim quote from the bid.
4. **Score:** only now is `answer_key.json` loaded. Claude Opus 5.5 matches flags to known issues → precision, recall, F1, false alarms, issues the human reviewer missed.

Structured output uses the Claude API's `output_config.format` with zod schemas (`lib/replay/schemas.ts`). Responses are cached in `.cache/` so re-runs are instant.

## Scanned pages (OCR)
A page with under 50 letters of text (page-number stamps ignored) but an image, or many drawn paths, is treated as a scan. Each one is sent on its own, as a one-page PDF, to Claude Sonnet 5.5 for a verbatim transcription that also marks `[signature present]`, `[signature line empty]`, `[stamp/seal present]` and handwriting. Up to 4 at a time and at most 80 per document; the text is tagged `[OCR page N]` and keeps its page number. Pages over the cap, or whose OCR fails, are marked unreadable, and requirements whose evidence is on them come back as "Cannot verify (page illegible)", never as missing. Uploads are OCR'd only after the access code and hourly cap pass; replay runs cache OCR in `.cache/`.

Bid pages that have their own text, a signature block ("Signature", "Name:", "signed"…) and an image are also shown to Claude, which reports only signature, empty-signature-line and stamp markers (at most 60 pages; never the tender). The page keeps its text and gets a `[Visual check of page N]` line, so a signature pasted as an image is no longer reported as missing.

Check what a PDF gives: `npx tsx --env-file=.env.local scripts/ocr-check.ts <file.pdf>` (add `--dry` to list scanned pages without calling Claude).

## Run
```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY
npx tsx --env-file=.env.local scripts/run.ts demo-grounds-maintenance   # CLI → results/<case>.json
npm run dev                  # UI at http://localhost:3000
npx vitest run               # scoring tests
```
Committed `results/*.json` let the UI show scorecards without an API key.

## Deploy (Railway)
Runs as one long-lived Node server (`npm run build`, then `npm start`), which the upload limits, the in-memory hourly cap and the disk cache rely on. Not suited to Vercel as is: 4.5 MB request limit, read-only disk, in-memory cap not shared between instances.
1. New project → Deploy from GitHub repo → `ash-singh/tender-replay`.
2. Variables: `ANTHROPIC_API_KEY`, and `ACCESS_CODE` (a long shared code; reviews are refused without it).
3. Settings → Networking → Generate domain.
Set a spend limit in the Claude Console too. "Run replay" is off on the hosted app; run replays locally.

## Add a case
`data/cases/<id>/` with `tender.pdf|md`, `bid.pdf|md`, `meta.json`, `answer_key.json`, optional `human_review.json`. Schemas in `lib/replay/schemas.ts`.

## Data
- `demo-grounds-maintenance`: **synthetic** tender and bid with 8 planted defects (fictional buyer and bidder), for development.

## Results
| Case | Requirements | Recall | Precision | Human recall | Hours saved |
|---|---|---|---|---|---|
| _fill after runs_ | | | | | |
