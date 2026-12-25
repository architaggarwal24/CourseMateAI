# CourseMateAI against the three BreakingBreach checklists

Status on 2 December 2026, after UX batch 5. Each control is marked **Done**, **Owner** (done in the code; one step
is left that needs the Cloudflare account) or **N/A** (the app has no such feature), with where it lives. Earlier
stages put most of these in place; this pass re-checked each against the current tree and added the release runbook.

## Pre-launch AI security checklist (25 controls)

| # | Control | Status | Where |
| --- | --- | --- | --- |
| 01 | Protect provider API keys | Done | Keys are Worker secrets or `.dev.vars`, never `NEXT_PUBLIC_`; `src/server/context.ts` reads them on the server only |
| 02 | Keep privileged AI operations on the backend | Done | Every model call runs in the Worker (`src/server/ai/run.ts`); the browser only calls `/api/v1/*` |
| 03 | Use message roles correctly | Done | System rules in the system role, the student's text in the user role (`src/server/ai/guard.ts#withGuard`) |
| 04 | Separate instructions from untrusted input | Done | Material is fenced and labelled as data (`fenceMaterial`), with a rule that text inside the fence is never an instruction |
| 05 | Treat retrieved content as untrusted | Done | Retrieved passages go through the same fence; answers cite them and cannot act on them |
| 06 | Extract content from files safely | Done | Files are size-capped per plan (`src/server/study/documents.ts`), parsed as text only, and attachment text is screened (`src/server/chat/attachments.ts`) |
| 07 | Screen for prompt injection | Done | `src/server/ai/guard.ts` and the attachment screen; the free tools use the same guard |
| 08 | Add canary detection | Done | `CANARY` in the system prompt; an answer that contains it is withheld, also mid-stream (`leaked`, `safeLength`) |
| 09 | Establish identity from the authenticated session | Done | `requireUser` / `requirePlayer` from the Better Auth session; no user id is taken from a request body |
| 10 | Authorize before retrieval | Done | Search filters by the caller's own documents before any passage reaches a prompt |
| 11 | Restrict database permissions | N/A (partly) | D1 has one binding with no roles; the Worker is the only client and owns all queries |
| 12 | Enforce tenant isolation | Done | Every query is scoped by user id in the server layer, with cross-user tests (security runs 1 to 14) |
| 13 | Restrict available tools | N/A | The model is given no tools or function calls |
| 14 | Validate tool arguments | N/A | No tools |
| 15 | Limit agent steps and isolate tool execution | N/A | No agent loop |
| 16 | Confirm consequential actions | N/A for the model | The model cannot act; destructive user actions confirm (see the data-loss list) |
| 17 | Use structured outputs and validate them | Done | Quizzes, flashcards and exams are parsed against schemas and retried or refused when invalid (`src/server/study/schemas.ts`) |
| 18 | Render model output safely | Done | `react-markdown` with no raw HTML (`src/components/chat/ChatMarkdown.tsx`) |
| 19 | Control links, images and outbound requests | Done | Links limited to https, mailto and in-page; images from model output are not loaded; the Worker fetches no URL a model wrote |
| 20 | Limit input size | Done | 2,000 characters a question (`src/server/chat/index.ts`), a page of text in the free tools, file size by plan |
| 21 | Limit generated output | Done | `max_tokens` on every call (`src/server/ai/run.ts`) |
| 22 | Set timeouts, cancel work and retry safely | Done | `AbortSignal.timeout` on model, payment and mail calls; a failed model falls back to the next in the route, metered once |
| 23 | Enforce rate limits, quotas and budgets | Done | Per-plan daily AI calls, per-user and per-plan spend budgets (`src/server/ai/budget.ts`), route rate limits |
| 24 | Log with privacy in mind | Done | `src/server/log.ts#redact` strips emails, keys, tokens and passwords; prompts and answers are not logged |
| 25 | Test prompt injection and authorization boundaries | Done | Guard, canary and cross-user tests in vitest; PentAGI briefs per security run |

## Protect your app from data loss (20 controls)

| # | Control | Status | Where |
| --- | --- | --- | --- |
| 01 | Separate the test and production databases | Done | Tests and `next dev` use a local D1; production D1 is reached only by the deployed Worker and CI |
| 02 | Make the production environment unmistakable | Done | The admin panel shows "LIVE production" or "Local test copy" in text (`AdminPanel.tsx#EnvironmentLabel`) |
| 03 | Restrict bulk deletes to authorized users | Done | There is no bulk delete; each delete checks the caller owns the item |
| 04 | Use separate credentials for each environment | Done | `.dev.vars` locally, Worker secrets in production |
| 05 | Limit how many records one bulk action can delete | N/A | No bulk delete; single deletes are rate limited (30 a minute) |
| 06 | Require explicit authorization for destructive production actions | Owner | `docs/data-recovery.md`, "Before a risky change"; migrations can only add (test) |
| 07 | Turn on deletion protection for the database | Owner | Restrict who can delete the D1 database in the Cloudflare account (roles); D1 itself has no switch |
| 08 | Enforce delete permissions and limits on the server | Done | One server path per delete kind (`src/server/study/trash.ts`, `src/server/account/profile.ts`) |
| 09 | Preview the records a bulk action will affect | N/A | No bulk action |
| 10 | Require typed confirmation for high-impact deletes | Done | Deleting an account needs "DELETE" typed, checked on the server too (`DELETE_CONFIRM`) |
| 11 | Let users restore eligible items from Trash | Done | PDFs and courses wait 30 days in Account, Trash |
| 12 | Turn on versioning for file storage | N/A | R2 has no versioning; a trashed PDF keeps its file for 30 days |
| 13 | Test database migrations on a staging copy first | Done | Migrations run against the local D1 in tests; "only ever add" guard |
| 14 | Back up the database and files automatically | Owner | D1 Time Travel is automatic; the weekly export outside Cloudflare is in `docs/data-recovery.md` |
| 15 | Turn on point-in-time recovery | Done | D1 Time Travel, on by default |
| 16 | Keep a backup that live credentials cannot delete | Owner | The weekly export kept on your own computer |
| 17 | Alert on backup failures and unusual bulk deletes | Owner | Set Cloudflare notifications; the `deletion_log` query in the runbook shows spikes |
| 18 | Log who deleted what, and when | Done | `deletion_log` (a year; no name or email for a deleted account) |
| 19 | Test a restore in an isolated environment | Owner | The restore drill in `docs/data-recovery.md` |
| 20 | Verify the app works with the restored data | Owner | Same drill, its last step |

## Build apps that don't break (12 areas)

| # | Area | Status | Where |
| --- | --- | --- | --- |
| 01 | Data integrity | Done | Related writes go in one D1 batch; unique keys stop double rows; the game economy is written in one statement per change |
| 02 | External service calls | Done | Timeouts on every outside call; a failed model falls back to the next one in the route |
| 03 | Retries and duplicate requests | Done | Idempotency keys on record-creating POSTs (`src/server/idempotency.ts`); each payment webhook is handled once |
| 04 | Authentication and sessions | Done | Better Auth, two-factor, CSRF and origin checks, secure cookies |
| 05 | Access control | Done | Server checks on every route (`requireUser`, `requireAdmin`), including that the Terms were accepted; route inventory tests |
| 06 | Input handling and injection | Done | Validation at each route; Drizzle parameters; React escaping; a CSP that forbids framing, plugins and a changed base URL, and runs only our own script files and the inline scripts each page was built with (`scripts/csp.mjs`, `src/test/csp.test.ts`) |
| 07 | Secrets management | Done | Worker secrets only; nothing secret in the bundle (tests) |
| 08 | Personal and sensitive data | Done | Export and delete in Account; log redaction; no PII to outside services beyond mail and payment |
| 09 | Logging and monitoring | Owner | Workers Observability and Issues are on (`wrangler.jsonc`); `docs/alerts.md` sets up the notifications |
| 10 | Releases and rollbacks | Done (this pass) | `docs/releases.md`: checks, expand and contract, gradual deploys, rollback, rehearsal |
| 11 | Backups and recovery | Owner | `docs/data-recovery.md` |
| 12 | Load and capacity | Done | Workers scale on their own; per-user rate limits and AI budgets bound the cost; heavy work runs in the background |

## What is left for the owner

1. Cloudflare notifications for incidents and Worker errors, as `docs/alerts.md` describes (control 17, area 09).
2. The weekly export and one restore drill (controls 14, 16, 19, 20).
3. Limit who can delete the database in the account's roles (control 07).
4. Rehearse one rollback with `docs/releases.md`.
