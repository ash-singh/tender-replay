# Tender by public link — design (short)

Approved 2026-12-10.

**Intent.** On `/review`, an end user can give the tender as a public link instead of uploading the PDF, so they need not download it first. The draft bid stays upload-only.

**Goals.** Accept a *direct* PDF link; tell the user on the page that only direct PDF links work; same limits and "store nothing" as uploads.
**Non-goals.** Tender portal notice pages, finding attachments on HTML pages, links behind a login, links for the bid.
**Anti-goals.** The server must not become a way to reach internal/private addresses (SSRF on Railway). A bad link must never cost a Claude call.

**Approaches.**
- *Server fetches the link* (chosen): works for any public https PDF; needs SSRF guards.
- *Browser fetches, then uploads*: no SSRF risk, but most government sites block cross-site downloads (CORS), so it would fail for most links.
- *Parse portal pages*: much larger job, many portals need a supplier login; declined.

**Design.**
- UI: Tender field offers "Upload PDF" or "Paste link". Hint under the link box: *"Must be a direct link to the PDF (the address ends in .pdf or downloads the file). Portal pages and links that need a login won't work — download the PDF and upload it instead."*
- Server: only `https:`, default port; host must resolve only to public IPs (private, loopback, link-local, CGNAT, multicast, reserved, IPv6 ULA/link-local and IPv4-mapped forms refused); redirects followed manually, max 3, each re-checked; 20 s timeout; download stops past 25 MB; then the existing checks (`%PDF-` magic, 300 tender pages, selectable text). Nothing stored.
- Errors in plain words (not a PDF → "may be a portal page: download and upload it"; 401/403 → "needs a login"; unreachable/timeout; blocked address).
- Both a file and a link → 400 "Give the tender as a file or a link, not both."
- Fetch happens before the hourly limiter and before any Claude call.

**Known limit (builder's call, documented).** DNS is checked before fetch, so DNS rebinding between check and connect is not closed. Acceptable for the access-code-gated demo.
