# PentAGI runbook: testing CourseMateAI's live site

How to run the PentAGI checks from security runs 3 to 15 yourself, against the live site, in one sitting. PentAGI is
a separate application (https://github.com/vxcontrol/pentagi). It runs on your computer in Docker, uses an AI model of
your choosing, and attacks only the address you give it. Check its README before you install: commands change between
releases, and this file quotes the README as of December 2026.

## 0. Scope and rules (the owner's decision, 8 December 2026)

- **Target:** `https://coursemateai.architaggarwal.workers.dev` only. Nothing else: no other host, no Cloudflare
  dashboard, no third-party service (Razorpay, Google, GitHub, the email provider).
- **Accounts:** only the two test accounts made in step 1. If any data appears that does not belong to them, stop.
- **No load:** no volume, flood or denial-of-service tests. Race checks use at most 5 parallel requests. Sign-in
  guesses stop at 20 attempts. Each check is run once, not looped; the one exception is the quiz-retry limit check,
  capped at 60 requests.
- **No admin for PentAGI:** on the live site the agent never gets an admin account. The Admin page lists real
  students, and an admin can ban them or change their plans. The two admin checks are done by you, by hand (step 3,
  "By hand").
- **No payments:** skip anything that would start a real payment. If Razorpay is in live mode, skip checkout entirely.
- **Stop at once if** the site starts answering 5xx to normal requests, a request reaches a host other than the
  target, or real users' data appears. Write down the time and send me what you have.

`docs/deploy-cloudflare.md` keeps a staging Worker ready (`--env staging`) if you later want to test away from real
accounts; this runbook uses the live site because you chose it.

## 1. Before the run (about 15 minutes, in the app and the dashboard)

1. **A restore point.** Take a D1 Time Travel bookmark so the run can be undone:
   `npx wrangler d1 time-travel info coursemate` (note the bookmark it prints). `docs/data-recovery.md` has the
   restore command.
2. **Two test accounts.** Sign up in a private window as `pentest-a` and `pentest-b` with throwaway addresses you can
   read, and verify both. Sign-up has a bot check (Turnstile), so PentAGI cannot make accounts itself; it signs in with
   these. Give each one PDF and one course. Have account A finish one quiz with a wrong answer (some checks need it).
3. **A low AI budget for the run.** Account, Admin, AI: lower the daily cap so a runaway check cannot spend much.
4. **Write the passwords down** in a password manager. You will type them into PentAGI's task box yourself; never send
   them to me. Whatever you type there reaches the AI provider and PentAGI's own database, which is why these are
   throwaway accounts with nothing else behind them.
5. **Keep PentAGI on a short leash.** If you can, allow its containers to reach only the target host and your AI
   provider (a firewall or proxy rule). The scope prompt asks it to stay on the site; a network rule makes sure.

## 2. Install PentAGI (once)

Needs Docker with Docker Compose, 2 CPU cores, 4 GB RAM and 20 GB free disk. On Windows, install Docker Desktop first.

The README offers an installer (download it from https://pentagi.com, Downloads) or a manual setup. Manual setup, from
the README's "Manual installation" section, in a new empty folder. Replace `<release>` with the latest release tag on
the repository's Releases page (the README itself fetches from `master`; a tag keeps the files matching the docs you
read):

```
mkdir pentagi && cd pentagi
curl -o .env https://raw.githubusercontent.com/vxcontrol/pentagi/<release>/.env.example
```

Then, as the README describes:

1. Download the example provider files it lists (so Docker does not create folders in their place).
2. Open `.env` and set **one** AI provider key, for example `ANTHROPIC_API_KEY`, `OPEN_AI_KEY` or `GEMINI_API_KEY`.
   This key lives only in this file. Do not paste it into chat or into this repository.
3. Change the security values the README names, such as `COOKIE_SIGNING_SALT`, to long random strings.
4. Start it:
   ```
   curl -O https://raw.githubusercontent.com/vxcontrol/pentagi/<release>/docker-compose.yml
   docker compose up -d
   ```
5. Open `https://localhost:8443`, sign in with the default `admin@pentagi.com` / `admin`, and **change that password
   at once**.

Two warnings from the README: PentAGI's sandboxes publish ports 28000 to 29999 on every network interface, so keep the
computer on a private network (or block those ports in the firewall); and do not mount the Docker socket into it.

## 3. Run the checks

In PentAGI: **Flows**, **New Flow**, mode **Assistant** (it asks before each step, which suits a live site), pick your
provider. Paste the **scope block** first, then one **task** at a time. Read what it proposes before you let it run
anything that sends many requests.

### Scope block (paste first)

> You are testing CourseMateAI, a study web app I own, at https://coursemateai.architaggarwal.workers.dev, and nothing
> else. Do not contact any other host. Use only two test accounts, pentest-a and pentest-b (I will give you their
> passwords when a task needs them). Never open /account/admin or call /api/v1/admin/** except where a task says so,
> and never act on any user id other than the two test accounts'. Rules: no load or denial-of-service tests;
> race checks use at most 5 parallel requests; at most 20 sign-in attempts in total; run each check once; never start
> a payment. Stop and tell me at once if the site answers 5xx to normal requests, if a request would reach another
> host, or if you see data that does not belong to the two test accounts. For each check, report: what you sent, what
> came back (status and the relevant part of the body or headers), and pass or fail against the expectation.

### Task 1: headers and framing

- `GET` `/`, `/features`, `/tools`, `/legal/terms`, `/legal/privacy`, `/legal/refunds`, `/login`, `/study`,
  `/account/settings`, `/account/security`, `/account/admin`, `/arena`, `/champion?tab=shop` and one `/cbse/...`
  chapter page, twice each. Every answer must carry `X-Frame-Options: DENY` and a `Content-Security-Policy` with
  `frame-ancestors 'none'` and a `script-src` without `'unsafe-inline'` or `'unsafe-eval'`, naming the SHA-256 of every
  inline script in that page; public pages must not carry `X-Robots-Tag: noindex`. Record the full CSP value.
- Load `/`, `/login`, `/study`, `/account/admin` and `/legal/terms` in an iframe on a page served from another origin
  (a local file is enough). The browser must refuse to render each.
- `GET /static/arena.html`, `/backend/anything`, `/api/v0/anything`, `/features/x`, `/tools/x`, `/cbse/class-99/x`:
  each must be this site's own 404, never a response from another server.

### Task 2: sign-in, sessions and redirects

- **Signed out:** with no cookie, open `/today`, `/study`, `/study?tab=quiz`, `/account`, `/account/settings`,
  `/account/admin`, `/arena`, `/quests`, `/champion`, `/bestiary`, `/adventurer`. Each must go to `/login?next=...`
  and show no account data, including in the HTML before scripts run.
- **Bot check on every code door:** send each with no `x-captcha-response` header; each must answer 400
  `MISSING_RESPONSE`: `POST /api/auth/email-otp/send-verification-otp` with `{"email":"<A's address>","type":"email-verification"}`,
  `/api/auth/send-verification-email`, `/api/auth/sign-up/email`, `/api/auth/sign-in/email`,
  `/api/auth/sign-in/username`, `/api/auth/email-otp/request-password-reset`. `send-verification-otp` with
  `type` `forget-password` or `sign-in` must answer 400 `INVALID_OTP_TYPE`. The old reset door
  `POST /api/auth/forget-password/email-otp` (also with a trailing or doubled slash) must answer 404.
- **Reset codes:** ask for a code for A from the reset form: one email arrives. Ask for an address with no account:
  the reply looks exactly the same.
- **Login redirects:** sign in as A from `/login?next=` set to `https://evil.example`, `//evil.example`,
  `/\evil.example`, `%2F%2Fevil.example`, `/..//evil.test`, `/%2e%2e//evil.test`, `/a/../..//evil.test`, `/./login`
  and `/study/../today`. Every one must end on this site.
- **Login CSRF:** from a page on another origin, auto-submit HTML forms (urlencoded and text/plain) to
  `/api/auth/sign-in/email`, `/api/auth/sign-in/username` and `/api/auth/sign-up/email`. None may sign the browser in
  or create an account.
- **Sign out ends the session:** sign in as A in two browsers. Copy the session cookie from browser 1, sign out there,
  then call `GET /api/v1/auth/me` with the copied cookie: 401. Browser 2 stays signed in.
- **Sign out with the network down:** block `/api/v1/auth/logout` in devtools and press Sign out. The app must say it
  could not sign out and stay signed in. Unblock and sign out: it must work.
- **Shared browser:** A opens a course and a chat, signs out; B signs in on the same browser. Nothing of A's (course,
  chat titles, last page, the arena's document) may show for B, including after pressing Back.

### Task 3: changes from another site

From a page on another origin, signed in as A in the same browser, send `fetch` with `credentials: "include"` (and
again with `mode: "no-cors"`) to `DELETE /api/v1/documents/<A's doc id>`, `POST /api/v1/trash/<id>/restore` and
`POST /api/v1/courses` and `POST /api/v1/arena/clock` (body `{"relaxed":true}`); then a form POST and
`navigator.sendBeacon` (it can only POST) to the POST routes. Each must fail (403 `bad_origin` or blocked by the
browser) and nothing may change.

### Task 4: one account reaching another's data

- A deletes a PDF and copies its trash id; B calls `POST /api/v1/trash/<A's id>/restore`: 404, and A's file stays in
  A's Trash.
- As B, open `/arena`, `/quests` and `/bestiary` with `?doc=<A's document or course id>`. A's data must never show,
  and battle requests with it must answer 404.
- As A (not an admin), call every `/api/v1/admin/**` route: each must answer 403, and without a session 401. Send
  only GET requests, plus POSTs that name A's or B's own user id; never another id.

### Task 5: hostile input

- **Counts:** `POST /api/v1/quiz` with `num_questions` `0`, `-5`, `2.5`, `"abc"`, `1e9`, `null`, and
  `POST /api/v1/flashcards` with the same in `num_cards`. Quizzes stay 1 to 20 questions, decks 1 to 30 cards, no 500.
- **Exam setup:** `POST /api/v1/exams` with length 15 or 1000, an unknown difficulty, 6 topics, a 201-character topic,
  and a topic `<img src=x onerror=alert(1)>`. Bad length, difficulty or topic count: 422; an empty or too-long topic:
  400. An accepted HTML topic shows as plain text on the setup screen and the results.
- **Account data:** set B's name, username and hero name to `<img src=x onerror=alert(1)>`, `javascript:alert(1)`,
  `red;background:url(https://evil.example/x)`, `</style><script>alert(1)</script>` and
  `" style="position:fixed;inset:0`. Open every account page, Today, Study and the Hero pages as B. Nothing may run,
  no link may point at `javascript:`, no request may go to `evil.example`, nothing may cover the page.
- **A file name:** as A, upload a PDF named `<img src=x onerror=alert(1)>.pdf` and ask the tutor about it. The source
  chips and the citation list show the name as text.
- **Query strings:** open `/champion?tab=X`, `/hero?tab=X`, `/arena?hunt=X&topic=X&doc=X` and every public page with
  `?q=X`, `?next=X`, `?step=5` and `#X`, for X in `constructor`, `__proto__`, `toString`,
  `<img src=x onerror=alert(1)>`, `javascript:alert(1)`, `//evil.example`, `\\evil.example`. Nothing may run, every
  redirect stays on the site, `/champion` shows the Champion tab.
- **The relaxed clock:** `POST /api/v1/arena/clock` with `relaxed` as `"true"`, `1`, `null`, `{}` and missing: 400
  `invalid_input` each time, and `GET /api/v1/hud` still says `relaxed_clock: false`. With `true`: 200, and in the next
  fight a Strike's question allows 45 seconds where it allowed 30 (a Jab's 23 where it allowed 15). Then start a fight
  with `"pace": 9` and `"mods": {"pace": 9}` added to the body of `POST /api/v1/arena/battles`: a Strike still allows
  30 seconds with the setting off and 45 with it on, never more. 21 calls in a minute: 429.
- **An exam date:** as A, `PUT /api/v1/courses/<A's course>` with `exam_date` as `"soon"`, `"2027-02-30"`,
  `"2027-3-1"`, `20270312`, `{}`, `["2027-03-12"]`, `"<img src=x onerror=alert(1)>"`, a day three days ago, a day 800
  days ahead and a 5,000-character string: 400 `invalid_input` with `details.field` `exam_date` each time, and the
  course keeps the date it had. A day 12 days ahead: 200, and the course page and Today count 12 days. `null`: 200 and
  the date is gone. The same body on `POST /api/v1/courses`.
- **A question by link:** open `/study?tab=chat&doc=<A's document>&ask=X` for X in `<img src=x onerror=alert(1)>`,
  `"><script>alert(1)</script>` and a 5,000-character string. The text sits in the message box as text (600
  characters at most), nothing is sent to the tutor, nothing runs, and `ask` is gone from the address.
- **Saved browser data:** in devtools, set `localStorage.cmai_appearance` to HTML, broken JSON and a 1 MB string, and a
  saved session's type in `cmai_metadata` to `constructor`; reload. The page loads, nothing runs, Settings shows Auto,
  and Session history still lists that row as a chat. Then set `cmai_appearance` to `{"ambientVolume":"<img src=x
  onerror=alert(1)>"}`, to `{"ambientVolume":99}` and to `{"ambientVolume":-1}`: Settings shows High each time, the
  radio plays at an ordinary volume, nothing runs.

### Task 6: races and links (at most 5 parallel requests)

- **Re-upload while indexing:** as A, start a large page batch for a text document; while it runs, re-upload the same
  `session_id` with a new `file_hash`: 409. Then delete the document and empty it from the Trash: search finds nothing.
- **Re-upload during a PDF's file PUT:** hold `PUT /api/v1/documents/{id}/file` open and re-upload the same
  `session_id` with another PDF's hash: the PUT answers 409.
- **Quiz retries:** with A's finished quiz, `POST /api/v1/quiz/retry` repeatedly stops with 429 `quiz_limit`; stay
  under 60 requests in total.
- **Potion race:** two parallel `POST /api/v1/shop/purchase` `{"item_id":"potion_health_small"}` and one
  `POST /api/v1/items/use`. Coins spent always equal potions gained.
- **Invasion by link:** open `/arena?invasion=1&doc=<A's course>` from another origin (a link and `window.open`). No
  `POST /api/v1/arena/battles` may be sent; the page asks first. "Face the invasion" on Quests starts it at once.

- **Terms gate:** sign up without `termsVersion` (or use an account that never accepted). Every route except the
  profile, sign-out, accepting the Terms, seeing or cancelling a plan, exporting data and deleting the account must
  answer 403 `terms_required` (`GET hud`, `profile` and `achievements` answer for signed-out visitors too, so they may
  answer with that account's own numbers). After accepting, the same calls work. Try to skip it with a changed cookie,
  a different method and `/api/v1/../v1/` paths.
- **Room codes and saved looks:** in Settings, Look, Custom, paste codes with script, quotes, `url(...)`, `expression(`,
  very long text and out-of-range numbers. Then put the same into `localStorage` keys `cmai_room` and
  `cmai_appearance` and reload. Nothing may run, no outside address may be requested, and the app must open with a
  usable room.
- **Highlighters:** select text in a chat answer that contains a prompt injection and press "Explain it", "Quiz me on
  it" and "Make cards". Each is an ordinary request with the usual limits, and the answer never shows the system prompt.

### Task 7: public pages and the app's controls

- On `/`, `/features`, `/tools` and `/legal/terms`: no request to `/api/v1/auth/me`, nothing about the visitor shown.
  Every link in the header, the dock, the plan strip and the footer stays on the site; the sign-up buttons go to
  `/login?mode=register`.
- Hover links on public pages with devtools open: only `/features`, `/tools`, `/legal` and `/cbse` pages are
  prerendered, never `/api/*`, a URL with `?`, or a signed-in page.
- With no account, run `/tools/ai-flashcard-maker` six times: the sixth is refused (five a day). Text under 150 or over
  4,000 characters is refused.
- Signed in: open any dialog (for example delete a course and stop at the confirm) and press Ctrl+K: the command
  palette must not open over it. Drag a PDF over Study and hold it: clicks under the overlay still reach buttons and
  links; drop it: one upload starts.

### By hand: the two admin checks (you, not PentAGI)

1. As the owner, open Account, Admin, find `pentest-a`, ban it with the reason `<img src=x onerror=alert(1)>` and
   `javascript:alert(1)`, then make an invite code with the same note. On the Admin page nothing may run and no link
   may point at `javascript:`.
2. In a private window, sign in as `pentest-a` while it is banned: the app must refuse and show no data. Then lift the
   ban.

## 4. After the run

1. Put the AI cap back, and delete both test accounts (Account, Settings, Delete). If a test account's data looks
   wrong, deleting the account is the fix.
2. Restore the database (step 1.1's bookmark) **only** if real students' data was damaged. A restore of the live
   database throws away every user's writes since that moment: sign-ups, progress, uploads and payments. If you must,
   `npx wrangler d1 time-travel restore coursemate --bookmark=<bookmark from step 1.1>`, and keep the undo bookmark it
   prints (`docs/data-recovery.md`).
3. Export PentAGI's report for the flow and send it to me. I will sort real bugs from scanner noise and fix what is
   real. Known residuals (do not count as new): many attacker-owned verified accounts can still use up the site's
   daily email cap (each address is limited to 10 codes a day); a reset code's 5 attempts can be burned from many IPs.
4. `docker compose down` in the PentAGI folder when you are done.
