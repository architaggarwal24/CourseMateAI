# Releases and rollbacks

How to ship a change to CourseMateAI so it can be tested, watched and undone. Written for topic 10 of the
BreakingBreach "Build apps that don't break" guide. Check Cloudflare's current Workers docs before relying on a
command quoted here; the CLI changes.

## Before a release

1. Run every suite on the exact tree you will ship: `npm run check` (type check and unit tests),
   `npx playwright test`, then `npm run cf:build`. CI (`.github/workflows/ci.yml`) runs the checks and the browser tests on every push. A red suite stops the release.
2. Check the Worker size: `npx wrangler deploy --dry-run` must stay under the plan's limit (3 MB gzip on the free
   plan).
3. New settings: every variable the new code reads must already be set in production (`npx wrangler secret list`).
   After deploying, open `/api/system/status`: it answers yes or no for the database, storage, search, AI and
   accounts, and names the setting that is missing (`src/server/status.ts`). Sign-in fails closed without
   `BETTER_AUTH_SECRET`, so a forgotten secret stops sign-in rather than weakening it.
4. Dependencies: `package-lock.json` is committed and installs use `npm ci`, so the build is the one that was tested.
   Treat a dependency update as its own change, with its own green run. Before adding a package, check the name is
   the one you meant on npmjs.com.

## Database changes: expand, then contract

Rolling back the code does not roll back a migration. Every migration therefore only adds: new tables, new columns,
new indexes. `src/server/migrations.test.ts` ("only ever add") fails if a migration drops or renames anything.

To rename or remove a column, do it across releases:

1. **Expand:** add the new column; the code writes both and reads the new one, falling back to the old.
2. **Migrate:** backfill the new column (a separate migration or a one-off script).
3. **Contract:** only once no deployed version reads the old column, remove it in a later release. This one step
   needs the test above updated on purpose, and a Time Travel bookmark first (see `docs/data-recovery.md`).

Each step is safe to roll back, because the previous code still finds what it expects.

## Releasing gradually

Workers keep every uploaded version. A cautious release uploads first and sends part of the traffic:

```
npm run cf:build
npx wrangler versions upload                     # the new version, not yet serving
npx wrangler versions deploy <new>@10% <old>@90% # one visitor in ten
```

Watch Workers Observability (enabled in `wrangler.jsonc`) for errors and slow requests for a while, then move to
100%. Small, frequent releases make it clear which change caused a problem.

## Rolling back

```
npx wrangler deployments list     # what is serving, and the versions before it
npx wrangler rollback             # back to the previous version (asks for a reason)
```

The previous version works with the database as it now stands, because migrations only ever add. If a release also
wrote bad data, restore it with Time Travel as `docs/data-recovery.md` describes, after rolling the code back.

## Rehearse

Once now, then every few months: deploy a harmless change to a preview Worker, roll it back with the commands above,
and check sign-in, an upload and a chat answer still work.
