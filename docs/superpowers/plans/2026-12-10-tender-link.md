# Tender by Public Link Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let end users give the tender on `/review` as a direct public PDF link instead of an upload.

**Architecture:** A new `lib/replay/fetch-pdf.ts` downloads a link safely (https only, public IPs only, manual redirects, timeout, byte cap) and returns bytes. `handleReview` takes the tender from either the `tender` file or the `tenderUrl` field, then runs the same PDF checks as uploads. The page gets an Upload/Link toggle with a hint.

**Tech Stack:** Next.js 15 route handler, Node `fetch`, `node:dns/promises`, `node:net` `BlockList`, vitest.

**Spec:** `docs/superpowers/specs/2026-12-10-tender-link-design.md`

## Global Constraints

- Every test runs with no API key and no network: inject `fetchImpl` and `lookup`; use `fakeLlm()` from `tests/helpers.ts`.
- Every rejection happens before any Claude call (assert `calls` has length 0, as `tests/review-guards.test.ts` does).
- Limits: `https:` only, default port only, max 3 redirects, 20 000 ms timeout, 25 MB (`LIMITS.maxBytes`), 300 tender pages.
- Store nothing: bytes live in memory only; use the uncached `callClaude`.
- Bid stays upload-only.
- Hint copy (exact): "Must be a direct link to the PDF (the address ends in .pdf or downloads the file). Portal pages and links that need a login won't work — download the PDF and upload it instead."
- Run tests: `npx vitest run`. Commit after each task (feature branch, not `main`).

## Review Focus

1. Redirect from a public host to `http://169.254.169.254/` or `127.0.0.1` → refused (test in Task 2).
2. Server that sends no `Content-Length` but streams > 25 MB → stops reading and refuses (Task 3).
3. HTML portal page served with status 200 → "not a PDF… portal page" message, not a parse error (Task 3).
4. Host resolving to both a public and a private IP → refused (Task 2).
5. Whitespace around the pasted link, or an empty `tenderUrl` alongside a file → treated as no link (Task 4).

---

### Task 1: Thin slice — link in, requirements out (happy path + UI)

**Files:**
- Create: `lib/replay/fetch-pdf.ts`
- Modify: `lib/replay/review.ts` (split `readPdf` into byte check + `bytesToPages`; read `tenderUrl`)
- Modify: `app/review/page.tsx`
- Test: `tests/review-link.test.ts`

**Interfaces:**
- Produces: `fetchPdf(url: string, deps?: FetchDeps): Promise<Uint8Array>` in `lib/replay/fetch-pdf.ts`; `type FetchDeps = { fetchImpl?: typeof fetch; lookup?: (host: string) => Promise<string[]>; maxBytes?: number; timeoutMs?: number; maxRedirects?: number }`; throws `LinkError(status: number, message: string)` (exported).
- Produces: `handleReview` deps gain `fetchDeps?: FetchDeps`.

- [ ] **Step 1: Write the failing test** `"reviews a tender given as a link"`: form with `tenderUrl=https://example.gov/t.pdf`, `fetchImpl` returning `new Response(tender.pdf bytes, {status:200})`, `lookup` returning `["93.184.216.34"]`. Assert status 200, `body.tenderPages === 2`, `body.requirements.length === 2`, `body.bidPages === null`.
- [ ] **Step 2:** `npx vitest run tests/review-link.test.ts` → FAIL (400 "Upload the tender").
- [ ] **Step 3: Implement** minimal `fetchPdf` (fetch, read bytes) and wire `handleReview`: if `tenderUrl` non-empty, `fetchPdf` then shared byte check (`%PDF-`, pages, text) with label `"tender"`; `LinkError` maps to a JSON error like `Rejection`.
- [ ] **Step 4: UI** — radio toggle "Upload PDF" / "Paste link" for the tender; link mode shows `<input name="tenderUrl" type="url" required>` with the exact hint copy; file input hidden/disabled in link mode so only one is sent. Update intro copy to "Upload the tender as a PDF, or paste a direct link to it".
- [ ] **Step 5:** `npx vitest run` → all PASS; `npm run lint` clean.
- [ ] **Step 6: Commit** `feat: accept tender as a direct PDF link`.

### Task 2: Address safety (SSRF)

**Files:** Modify `lib/replay/fetch-pdf.ts`; Test `tests/fetch-pdf.test.ts`

**Interfaces:** Produces `isPublicIp(ip: string): boolean` (exported for tests). Default `lookup` = `dns.lookup(host, { all: true })` mapped to addresses.

- [ ] **Step 1: Failing tests** (each asserts `LinkError` status 400 and `fetchImpl` never called unless noted):
  - `http://…` refused ("must start with https").
  - `https://host:8443/x.pdf` refused.
  - `lookup` → `["10.0.0.5"]` refused; also `127.0.0.1`, `169.254.169.254`, `100.64.0.1`, `::1`, `fd00::1`, `fe80::1`, `::ffff:127.0.0.1`.
  - `lookup` → `["93.184.216.34", "10.0.0.5"]` refused.
  - Literal IP host `https://127.0.0.1/x.pdf` refused.
  - Redirect: first response `302 Location: http://169.254.169.254/` → refused; `fetchImpl` called once.
  - Redirect chain of 4 → refused ("too many redirects"); chain of 3 to a public PDF → returns bytes.
  - `isPublicIp("8.8.8.8") === true`.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement** URL parse + scheme/port check, resolve with `lookup` (use the IP directly if host is a literal), every address through `isPublicIp` (`BlockList` with v4 ranges 0/8, 10/8, 100.64/10, 127/8, 169.254/16, 172.16/12, 192.0.0/24, 192.168/16, 198.18/15, 224/4, 240/4; v6 ::/128, ::1/128, fc00::/7, fe80::/10; unwrap `::ffff:` to v4). Fetch with `redirect: "manual"`, loop up to `maxRedirects` (3), re-checking each `Location` resolved against the current URL.
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat: refuse private addresses and unsafe redirects for tender links`.

### Task 3: Download limits and plain-language errors

**Files:** Modify `lib/replay/fetch-pdf.ts`; Test `tests/fetch-pdf.test.ts`

- [ ] **Step 1: Failing tests:**
  - `Content-Length` > `maxBytes` → 413 before reading body.
  - No `Content-Length`, streamed body over `maxBytes` (use `maxBytes: 100` and a `ReadableStream` of 200 bytes) → 413, stream cancelled.
  - `fetchImpl` that never resolves with `timeoutMs: 50` → 504, message matches /took too long/.
  - Status 401 and 403 → 422 message matches /login/; 404 → 422 /not found/; network error (fetchImpl rejects) → 422 /could not be reached/.
  - 200 with `<!doctype html>` body → 415 message matches /portal page/ and /upload/.
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement** `AbortSignal.timeout(timeoutMs)` passed to every hop; read body via reader, summing bytes and cancelling past cap; status mapping; `%PDF-` check in `fetchPdf` with the portal-page message (the generic check in `review.ts` stays for uploads).
- [ ] **Step 4:** run → PASS.
- [ ] **Step 5: Commit** `feat: timeouts, size cap and clear errors for tender links`.

### Task 4: Input rules at the endpoint

**Files:** Modify `lib/replay/review.ts`; Test `tests/review-link.test.ts`

- [ ] **Step 1: Failing tests** (via `rejected()` pattern — no Claude calls):
  - file and non-empty `tenderUrl` both sent → 400, /file or a link, not both/.
  - neither → 400, /Upload the tender as a PDF or paste a link/.
  - `tenderUrl` = `"  "` plus a valid file → 200 (blank link ignored).
  - `tenderUrl` with surrounding spaces is trimmed before fetching (assert URL seen by `fetchImpl`).
  - Link to a PDF over 300 pages-limit (`limits: { maxTenderPages: 1 }`) → 413.
  - Bad link with wrong access code → 401 and `fetchImpl` never called (access check first).
- [ ] **Step 2:** run → FAIL.
- [ ] **Step 3: Implement** the rules; order: access → input shape → fetch/read → limiter → Claude.
- [ ] **Step 4:** `npx vitest run` and `npm run lint` → PASS.
- [ ] **Step 5: Commit** `feat: tender link input rules`.

### Task 5: Manual check

- [ ] `npm run dev`, open `/review`, toggle to "Paste link", confirm hint text, paste a known public tender PDF link with no access code set locally. Only a free check: confirm an HTML page link and `https://127.0.0.1/x.pdf` show the right errors **without** running a paid review. Ask the user before any run that calls Claude.
