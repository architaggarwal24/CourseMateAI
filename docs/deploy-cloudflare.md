# CourseMate on Cloudflare Workers (Phase 4)

Phase 4 moved the whole app onto Cloudflare, one area at a time, and then removed the Python backend:

| Stage | Area |
|---|---|
| 4.0 | the base (this guide) |
| 4.1 | accounts and admin |
| 4.2 | documents and search |
| 4.3 | the AI layer |
| 4.4 | study tools |
| 4.5 | the game |
| 4.6 | billing, policy pages, and the Python backend deleted |

```
browser ── https://coursemateai.<you>.workers.dev (or your domain)
              │  Cloudflare Worker: the Next.js app (OpenNext) and the whole API (src/app/api/…)
              │  bindings: D1 (DB), R2 (FILES), Workers AI (AI), Vectorize (VECTORS)
              └─ outbound: your AI providers, Razorpay (when payments are on), the email service
```

Nothing runs on your PC. An `/api` path no route answers is a JSON 404.

Pushing to `main` deploys the app, once the tests pass (GitHub Actions, `.github/workflows/ci.yml`).

## What you need

- A Cloudflare account. The free plan allows commercial use. **Workers Paid** (about $5 a month) raises the limits and is needed later for Queues and Durable Objects. Check the current prices on cloudflare.com.
- Node.js 22 and the project folder (`npm ci` done).
- Your GitHub repository.

## One-time setup (PowerShell, in the project folder)

1. **Log in:** `npx wrangler login`. A browser opens; allow it.
2. **Create the database** in Asia-Pacific:
   ```powershell
   npx wrangler d1 create coursemate --location apac
   ```
   Copy the printed `database_id` into `wrangler.jsonc`, replacing the `00000000-…` placeholder. Commit it: it isn't a secret.
3. **Create the file bucket:**
   ```powershell
   npx wrangler r2 bucket create coursemate-files
   ```
4. **Migrate the database:** `npm run db:migrate:remote`.
5. **First deploy, by hand:** `npm run cf:deploy`. It prints the address, e.g. `https://coursemateai.<you>.workers.dev`.
6. **Settings:** in the Cloudflare dashboard, open Workers & Pages → `coursemateai` → Settings → Variables and Secrets. Add:

   | Name | Value |
   |---|---|
   | `OWNER_EMAIL` | your email (see *Accounts* below) |
   | `BETTER_AUTH_SECRET` (Secret) | 32+ random characters (see *Accounts*) |

   A deploy keeps these, because `keep_vars` is set in `wrangler.jsonc`. To generate a secret:
   `node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"`
7. **Check:** open `https://<address>/api/system/status`. It should answer `"ok": true`, with the database, storage, search and accounts ok.

## Accounts (Stage 4.1)

Sign-up, sign-in, email codes, two-step sign-in, Google, and the admin page all run on the Worker. They use Better Auth, with the code in `src/server/auth`.

**Settings** (Cloudflare dashboard → `coursemateai` → Settings → Variables and Secrets):

| Name | Needed | What it does |
|---|---|---|
| `BETTER_AUTH_SECRET` (Secret) | yes | 32+ random characters. Signs sessions and encrypts two-step secrets. **Never change it once people have accounts.** |
| `OWNER_EMAIL` | yes | Your email. That account is always an admin and on Archmage, once its email is verified. |
| `BETTER_AUTH_URL` | with a custom domain | e.g. `https://study.example.com`, so links and Google's redirect use your domain. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (Secret) | for Google sign-in | See below. Without them there's no Google button. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` (Secret) | for GitHub sign-in | See below. |
| `EMAIL_FROM` | to send codes | e.g. `CourseMate <no-reply@study.example.com>` |
| `RESEND_API_KEY` (Secret) | one way to send codes | See *Emails*. |
| `EMAIL_DAILY_CAP` | optional | Emails a day for the whole site (default 100). Also at most 5 codes an hour go to one address. |
| `OLLAMA_API_KEY` (Secret) | optional | Ollama's cloud models as `ollama-cloud:<model>` (e.g. `ollama-cloud:gpt-oss:120b`), no tunnel needed. Key from ollama.com → Settings → Keys. |
| `PASSWORD_BREACH_CHECK` | optional | `off` stops checking new passwords against Have I Been Pwned (on by default). |
| `PASSWORD_HASH_ITERATIONS` | no | Default 20000, which fits the free plan's CPU limit. On Workers Paid, set `100000` (the most Workers allows). Each password is re-hashed at the user's next sign-in. |

**Making yourself the owner:**
1. Set `OWNER_EMAIL`.
2. Sign up with that email.
3. Verify the email. Without an email service, the code is in the Worker's log: run `npx wrangler tail` and look for `[coursemate-email]`, or use Workers & Pages → `coursemateai` → Logs.
4. **Account → Admin** appears.

Sign up as the owner before anyone else can. Until the email is verified the account isn't the owner. If someone did register your address first, verifying tells you to reset the password instead: the reset proves the mailbox, signs every device out and removes any Google or GitHub login that was on the account, so the account is then only yours.

**Emails** (verification and password-reset codes, and emailed two-step codes):
- **Cloudflare Email Service:** needs Workers Paid and a sending domain set up in the dashboard (Email Service). Then add this to `wrangler.jsonc`:
  ```jsonc
  "send_email": [{ "name": "EMAIL" }]
  ```
  and set `EMAIL_FROM`.
- **Resend:** has a free tier. Add your domain on resend.com, then set `RESEND_API_KEY` and `EMAIL_FROM`.
- **Neither (the default):** nothing is sent.
  - Sign-up doesn't ask for a code.
  - Codes are written to the Worker's log, for you.
  - Students can't reset a forgotten password themselves. You can ban and re-invite, or set up email.

**Bot check (Cloudflare Turnstile):** optional, recommended once the site is public.
1. Cloudflare dashboard → *Turnstile* → *Add widget*: hostname `coursemateai.<you>.workers.dev` (and your own domain), mode *Managed*.
2. Set `TURNSTILE_SITE_KEY` (a plain variable: it is shown in the page) and `npx wrangler secret put TURNSTILE_SECRET_KEY`.

With both set, sign-up, sign-in and password-reset requests need a passed check (most people never see it; it shows above the button only when Cloudflare wants a click). With either missing, the check is off.

**Google sign-in:**
1. In Google Cloud Console → APIs & Services → Credentials, create an *OAuth client ID* of type *Web application*.
2. Under *Authorised redirect URIs*, add `https://<your address>/api/auth/callback/google`.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

A Google account with the same email as an existing account signs into that account.

**GitHub sign-in:**
1. GitHub → Settings → Developer settings → *OAuth Apps* → *New OAuth App*.
2. *Homepage URL*: your address. *Authorization callback URL*: `https://<your address>/api/auth/callback/github`. Leave *Enable Device Flow* off.
3. After registering, *Add redirect URI* `http://localhost:3000/api/auth/callback/github` for `npm run dev` (an OAuth App takes up to 10). Upload `public/icons/maskable-512.png` as the logo.
4. Copy the *Client ID* into `GITHUB_CLIENT_ID`; *Generate a new client secret* (shown once) into `GITHUB_CLIENT_SECRET`.

A GitHub account signs into an existing account with the same email only when GitHub says that address is verified.

Each button appears on the login page as soon as its id and secret are set (`npx wrangler secret put <NAME>`); no redeploy needed.

**Limits that protect accounts:**

| Action | Limit |
|---|---|
| sign-in | 5 a minute per address |
| sign-up | 10 an hour |
| codes | 3 a minute |
| redeeming invite codes | 10 an hour |
| admin actions | 120 a minute |

They're kept in D1, so every Worker instance shares them.

## Documents and search (Stage 4.2)

PDFs, their text and search all run on Cloudflare:

- **Reading the PDF:** done in the browser (pdf.js). The Worker never parses a PDF, so it fits the free plan's CPU limit.
- **The file:** kept in R2 (`FILES`) for the page viewer.
- **The text:** each page is cut into chunks (1000 characters), stored in D1.
- **Search:** each chunk is embedded by Workers AI (`@cf/baai/bge-small-en-v1.5`) and the vectors go in Vectorize (`VECTORS`).

**One-time setup** (in the project folder):

```powershell
npx wrangler vectorize create coursemate-chunks --dimensions=384 --metric=cosine
npx wrangler vectorize create-metadata-index coursemate-chunks --property-name=doc --type=string
```

Create the metadata index before uploading anything: vectors added earlier can't be filtered by document. Also give the GitHub deploy token **Account → Vectorize → Edit** and **Account → Workers AI → Read**.

**Check:** `/api/system/status` shows `search: ok`. Then upload a PDF and try `/api/v1/documents/<id>/search?q=<a question>`, which lists the passages the chat would answer from.

**Running it locally:** Workers AI and Vectorize only run on Cloudflare's network. `wrangler.jsonc` marks the Vectorize binding `"remote": true`, so `npm run dev` / `cf:preview` use the real `coursemate-chunks` index; run `npx wrangler login` once on that computer (and restart `npm run dev`). Without it an upload stops with "Couldn't save this PDF to the search index" and the log says `Binding VECTORS needs to be run remotely`. Dev PDFs get their own ids, so they never mix with real users' passages; deleting a PDF in dev removes its vectors. The tests use stand-ins (`src/server/test/search-fakes.ts`).

**Scanned PDFs** (photos of pages, no text layer) are refused before anything is uploaded, with a message saying so.

**Free plan limits:**

| Service | Free allowance | About |
|---|---|---|
| Workers AI | 10,000 neurons a day | ~20,000 chunks embedded a day |
| Vectorize | 5 million stored dimensions | ~13,000 chunks in all, i.e. 10–15 textbooks across every user |
| Workers Paid | 10 million stored dimensions included, then very cheap | — |

A deleted document frees its share.

## AI (Stage 4.3)

Every AI call is the server's: students can't add keys of their own. Each call counts against the student's plan: calls a day and tokens a month.

**Models** (dashboard → Variables and Secrets):

| Setting | What it is | Example |
|---|---|---|
| `LLM_FAST` | a cheap API model | `gemini:gemini-3.5-flash-lite` |
| `LLM_STRONG` | for questions and answers (default: `LLM_FAST`) | `gemini:gemini-3.8-flash` |
| `LLM_PREMIUM` | the strongest, for Archmage (default: `LLM_STRONG`) | `claude:claude-sonnet-5-5` |
| `GOOGLE_API_KEY` / `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `NVIDIA_API_KEY` (Secrets) | the key for each provider you use | |
| `WORKERS_AI_MODEL` | small jobs (follow-up rewrites, boss lines) on Workers AI | default `@cf/google/gemma-4-26b-a4b-it` (Cloudflare retired `@cf/meta/llama-3.1-8b-instruct-fp8` and the Llama 3.2 models on 20 Nov 2026: calls to them fail with error 5028) |

**Who gets what:**

| Plan | Questions | Small jobs |
|---|---|---|
| Apprentice | fast, then strong | Workers AI, then fast |
| Scholar, Sage | strong, then fast | Workers AI, then fast |
| Archmage | premium, then strong, then fast | fast, then Workers AI |

If a model fails, the next one in the line takes over. Workers AI is always the last resort. `MODEL_ROUTES_JSON` overrides any of this.

**Costs and the cap:**
- Set real prices in `MODEL_PRICES_JSON`, in US dollars per 1M tokens, e.g. `{"gemini:gemini-3.8-flash": [0.3, 2.5], "claude:*": [3, 15]}`. A model without a price is counted at `[1, 4]` and shown as *estimated* in Admin.
- **Admin → AI spend** shows today's spend, the last 30 days by model, and which model answers what.
- It also sets the **daily cap** (default $2, about ₹170). Once the day's spend reaches the cap, every call goes to Workers AI until midnight UTC: answers get simpler, but the app never stops.
- Only the owner changes the cap, and never above **`AI_DAILY_CAP_MAX_USD`** (default $20; there is no "off"). Other admins see it but can't change it. To go higher, raise `AI_DAILY_CAP_MAX_USD` in the dashboard on purpose.
- **Daily budgets** sit under the cap, in the same card: per plan (all its users together), per user (by plan) and for the free tools. They start at Apprentice $0.25 for the plan and $0.02 a user; Scholar $0.05, Sage $0.10 and Archmage $0.20 a user (each under the plan's price over 30 days); free tools $0.10. An empty field is no limit at that level. Owners skip the plan and user budgets, never the cap.
- **Why they can't be passed:** before each call to a paid model, its worst-case cost (input counted as bytes, output as the max output tokens) is reserved against every budget that applies in one database transaction, and a CHECK on the `ai_budget` table refuses any reservation that would go over. After the call it settles to the real cost. A refused model is skipped and the free Workers AI model answers. Keep `MODEL_PRICES_JSON` right: an unpriced model is charged at a high estimate, but a price set too low would let real spend pass the limits.
- **A Google-side backstop:** see `docs/one-paid-key-guide.md` section 6 (Prepay billing with a small balance, a project spend cap, budget alerts, a key restricted to the Generative Language API).
- **Files and pictures (Files stages 1–4):**
  - Course files can be PDF, Word, PowerPoint, Excel, text or photos. Office and text files are read in the browser, and only their text is uploaded.
  - Photos and scanned PDFs are drawn to JPEG in the browser and read by the cheapest model that can see (`POST /documents/{id}/ocr`). The free Workers AI model is skipped, since it can't see.
  - Scanned pages have their own daily cap: Apprentice 10, Scholar 50, Sage 150, Archmage 400 (`OCR_PAGES_DAY` in `src/server/study/ocr-limits.ts`). They don't count as AI calls, but the money budgets still hold.
  - Files attached in the tutor chat are for that question only. Pictures go to Gemini, Claude or OpenAI, and each one counts as 3,000 input tokens in the worst case.

**Check:** `/api/system/status` shows `ai.detail` as your fast model. Without any key it says Workers AI only.

## Study tools (Stage 4.4)

Quizzes, flashcards, notes, the history, the review queue, exams and the concept map run on the Worker. Nothing to set up: migration `0004_study` adds their tables on deploy.

- **A topic must be in the document.** Quiz, flashcards and notes search it first; below `TOPIC_MIN_SIMILARITY` (default 0.40) the answer is "not covered in your PDF", with no AI call.
- **Cached for a week:** the same flashcards or notes request (same document, topic and options) is answered from D1 for `GENERATION_CACHE_DAYS` days (default 7; 0 turns it off).
- **Quizzes are never repeated.** A quiz asks the model for whole batches of 5. The spare questions go to the student's own question bank for that document and topic. The next quiz takes questions they haven't had from the bank, with no AI call, before writing new ones. Banks are per student, never shared.
- **Review queue:** FSRS (`ts-fsrs`), one queue per student, 20 new cards a day (days are UTC).
- **Exams:** written in parallel batches. The score report is the results page itself: **Save as PDF** opens the browser's print dialog and prints only the report.
- **Concept map:** one AI pass per PDF (by file hash), reused by every course with that PDF. The map is made inside the *Make the concept map* request while the page polls for its progress line. If the tab closes mid-way, the build shows as stalled after about 6 minutes and can be started again.

## The game (Stage 4.5)

XP, coins, levels, streaks, daily quests, achievements, the shop, potions, champions, the arena (battles, Nemesis, leaderboards) and Expeditions all run on the Worker. Migrations `0005_game` and `0006_arena` add their tables on deploy. Nothing to set up.

- **A player's day** (streaks, daily quests, daily caps) is their own local date: the browser sends its time zone with every request.
- **The game's numbers** (prices, rewards, quests, achievements, levels, relics) are in `src/server/game/content/*.json`. Change a number there, push, and the game changes.
- **Arena questions** come from your strong model in batches of 6. The boss's topic lines come from a small job (Workers AI on most plans). Each batch counts as one AI call on the student's plan.

## Auto-deploy from GitHub

1. Cloudflare dashboard → *My Profile* → API Tokens → *Create Token* → template **Edit Cloudflare Workers**. Make sure these *Account* permissions are on it (add any missing): *Workers Scripts → Edit*, *D1 → Edit*, *Workers R2 Storage → Edit*, *Vectorize → Edit*, *Workers AI → Read*. Account Resources: your account only. Create it and copy the token (shown once).
2. In GitHub: repository → Settings → Environments → *New environment* named `production`. Under *Deployment branches and tags* choose *Selected branches* and add `main`. Then, in that environment, *Add environment secret*:
   - `CLOUDFLARE_API_TOKEN`: the token;
   - `CLOUDFLARE_ACCOUNT_ID`: the long hex id in the dashboard URL (`dash.cloudflare.com/<account id>/...`), or run `npx wrangler whoami`.

   Environment secrets reach only jobs that run from `main`, so a workflow edited on another branch can't use the token (security audit run 2). If you added them as repository secrets before, delete those.
3. Push to `main`. The **deploy** job starts straight away, without waiting for the tests (a commit that doesn't compile still fails the build). It builds with OpenNext, migrates D1 and deploys. Without the two secrets the deploy job fails (red X) and says which secret is missing. After adding them, open the latest run → *Re-run all jobs*.

A deploy doesn't cut off people already using the app: requests that are already running finish on the old version.

Don't also connect the repository under Workers Builds in the dashboard (Worker → Settings → Build): every push would deploy twice, and Workers Builds skips the tests and the D1 migrations. If it is connected, disconnect it there.

**Renaming the Worker:** change `"name"` and the `WORKER_SELF_REFERENCE` `"service"` in `wrangler.jsonc` together, deploy (a new Worker is created), set its Variables and Secrets again (they belong to a Worker), then delete the old Worker. D1 and R2 aren't touched.

## Staging (for security testing)

A second copy of the app with its own Worker, database, file bucket and search index, for PentAGI and other tests that create accounts and spend AI. `wrangler.jsonc` has it as the `staging` environment.

1. Once:
   ```
   npx wrangler d1 create coursemate-staging --location apac
   npx wrangler r2 bucket create coursemate-files-staging
   npx wrangler vectorize create coursemate-chunks-staging --dimensions=384 --metric=cosine
   npx wrangler vectorize create-metadata-index coursemate-chunks-staging --property-name=doc --type=string
   ```
   Paste the database id over `PASTE_STAGING_DATABASE_ID` in `wrangler.jsonc`.
2. Its settings, with `--env staging` on each: `npx wrangler secret put BETTER_AUTH_SECRET --env staging` (a new value), `OWNER_EMAIL`, and an AI key. Leave email and Turnstile unset (or use Turnstile's test keys).
3. `npm run db:migrate:staging`, then `npm run cf:deploy:staging`.

Staging is public on its `workers.dev` address while it is deployed, with no bot check and your AI key. Keep its AI budget low (Admin → AI), and when you're not testing, turn its address off: Workers & Pages → `coursemateai-staging` → Settings → Domains & Routes → `workers.dev` → Disable (or delete the Worker).

Point a test tool at production only within a written scope, as `docs/pentagi-runbook.md` sets out (test accounts, no load, a Time Travel bookmark first).

## Payments (Stage 4.6)

Off by default: everyone is on Free, the owner on Archmage, and the upgrade buttons say "coming soon". To sell plans with Razorpay, follow **docs/payments.md** and then add, under Variables and Secrets:

| Name | Value |
|---|---|
| `PAYMENTS_ENABLED` | `1` |
| `RAZORPAY_KEY_ID` | `rzp_test_…` (later `rzp_live_…`) |
| `RAZORPAY_KEY_SECRET` (Secret) | from Razorpay → API keys |
| `RAZORPAY_WEBHOOK_SECRET` (Secret) | the secret you typed when adding the webhook |
| `RAZORPAY_PLAN_IDS_JSON` | `{"scholar:month": "plan_…", …}` |

The webhook URL is `https://<address>/api/v1/billing/webhook`. Migration `0007_billing` adds the tables on deploy.

## Policy pages (Stage 4.6)

`/legal/terms`, `/legal/privacy` and `/legal/refunds`, linked from the sign-in page. Razorpay asks for these (plus a contact) when it reviews the site. The operator's name, email and the "last updated" date are in `src/app/legal/legal.ts`. Read them through before going live: they are a sensible starting point, not legal advice.

## Search engines and link previews (SEO P0)

- **`NEXT_PUBLIC_SITE_URL`** (build time, not a Worker setting): the one canonical address, e.g. `https://coursemateai.architaggarwal.workers.dev`. Canonical tags, Open Graph/Twitter tags, `robots.txt`, `sitemap.xml` and the homepage JSON-LD all use it. It's read when the app is **built**, so set it where `opennextjs-cloudflare build` runs: the deploy job in `.github/workflows/ci.yml` already sets it; for a deploy from your computer put `NEXT_PUBLIC_SITE_URL=https://...` in `.env.production` (not committed). A production build without a valid https address **fails on purpose**. If you move to your own domain, change it there, set `BETTER_AUTH_URL` to match, and redeploy.
- **Indexed:** only the pages in `src/lib/site.ts` `PUBLIC_PAGES` (the homepage and the three policies), and only they are in `/sitemap.xml`.
- **Never indexed:** the app (`/today`, `/study`, `/hero`, `/account`), `/login`, `/offline` and `/api/*`. They carry `noindex` in the page and an `X-Robots-Tag` header. `robots.txt` skips only `/api/`: blocking the app pages would stop crawlers from seeing their noindex, and sign-in is what keeps them private.
- **Check after a deploy:** `https://<site>/robots.txt`, `https://<site>/sitemap.xml`, `https://<site>/opengraph-image.png` (all 200), and that the Cloudflare dashboard has no bot challenge on those paths (Security → Bots).

## Pages, their cache and the script rules (CSP)

- Every page is built once and served as built, from the Worker's static files (`open-next.config.ts`). No page is rendered per visit.
- After `next build`, `scripts/csp.mjs` writes a Content-Security-Policy for each page. It names the page's own inline scripts by their hash, our own script files, Cloudflare's bot check and Razorpay's checkout. The browser refuses any other script.
- `npm run cf:build` also puts the built pages among the static files. Always build with it (`cf:deploy` and the deploy job do). Without those pages the Worker renders every page again, with inline scripts no policy names, and the browser refuses them.
- The deploy job checks ten live pages at the end ("The live pages run their own scripts"). If that step is red, roll back (`docs/releases.md`). By hand: `node scripts/csp.mjs --live https://<site>`.
- A new outside script (analytics, a widget) needs its address in `SCRIPT_HOSTS` in `scripts/csp.mjs`, or it won't load.

## Working on it locally

| Command (in the project folder) | What it does |
|---|---|
| `npm run dev` | Next.js dev server; D1 and R2 come from wrangler's local copy (`.wrangler/`) |
| `npm run db:migrate:local` | migrate that local D1 |
| `npm run cf:preview` | build the real Worker and run it locally on :8787 (the same runtime as production) |
| `npm run db:generate` | after changing `src/server/db/schema.ts`, write the next migration into `migrations/` |
| `npm run cf:typegen` | after changing `wrangler.jsonc`, regenerate `cloudflare-env.d.ts` |

Local settings go in `.dev.vars` (copy `.dev.vars.example`); it's never committed.

## Rules for the server code

- **Routes** go in `src/app/api/v1/<area>/…/route.ts`. Anything else under `/api` is answered by `src/app/api/[...path]/route.ts` with a JSON 404. `src/lib/api/schema.test.ts` checks every path the client is typed for has a route.
- **Errors** use `apiError()` (`src/server/errors.ts`): the same `{ error: { code, message, action, details } }` shape the UI already reads.
- **Bindings** come from `getEnv()` (`src/server/env.ts`). Tests use a real local D1/R2 (`localPlatform()` in `src/server/test/platform.ts`) and start server test files with `/** @vitest-environment node */`.
- **Migrations only add.** The deploy migrates before the new version goes live, so the version still serving must keep working. `src/server/migrations.test.ts` enforces this.

## Costs and limits to know

These are as of 2026; check them on cloudflare.com.

- **Free plan:**
  - 100,000 Worker requests a day.
  - 10 ms of CPU per request. Waiting on AI providers doesn't count as CPU. Heavy steps (PDF parsing, embedding) are designed for this in Stage 4.2.
  - A 3 MB (gzip) Worker. CourseMate's is 2.44 MB (December 2026). `npm run build` runs `scripts/dedupe-chunks.mjs`, which stops the same server chunk being bundled twice (that alone was 450 KB). Past 3 MB means Workers Paid (10 MB).
  - If the logs show error 1102 (CPU exceeded), switch to Workers Paid.
- **Workers Paid (about $5 a month):** 10 million requests a month included, up to 5 minutes of CPU per request, Queues and Durable Objects.
- **D1:** 5 GB on the free plan; one primary database (set to Asia-Pacific).
- **R2:** 10 GB free, and no download (egress) fees.
