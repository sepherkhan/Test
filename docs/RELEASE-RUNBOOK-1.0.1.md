# Release Runbook 1.0.1 — Phone Only

You are RIGBY. Only you merge and deploy. You need only your iPhone: Safari, the Freebuff app and the Freebuff coding chat.

Each step has a label:

- **(you tap)** — tap this in the Freebuff app or the Sites dashboard.
- **(coding chat)** — paste the block into the Freebuff coding chat; the coding chat runs it.

Stop if a check fails.

## 1. Before you start

1. **Get the release code (branch). (coding chat)** Paste:
```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch release/1.0.1-integration
git merge --ff-only origin/release/1.0.1-integration
```
2. **Install the tools (dependencies). (coding chat)** Paste:
```bash
npm ci
```
3. **Fill the 2 legal values if empty. (coding chat)** Paste this into the Freebuff coding chat, and replace the two `<...>` parts with the email and the law that you choose:
```bash
npm run legal:fill -- --email "<your support email>" --law "<the law you choose>"
```
You choose both values. Before you choose, read the current contact sentence and governing-law sentence in `public/privacy.html`, `public/support.html` and `public/terms.html` (English and Chinese on each page); you must read them first. Read the current contact and governing-law sentences in the files `public/privacy.html`, `public/support.html` and `public/terms.html` on branch `release/1.0.1-integration`, in English and Chinese. The live site does not show these files yet, so the files on the branch are the ones to read. To read them from a phone, ask the coding chat to show you those three files, or open them in the Freebuff app. They must match the privacy policy and the terms you want to stand behind. The command cannot check that your values match those sentences; only you can check that. See `docs/LEGAL-TOKENS-FILL-1.0.1.md` for what each value should look like. The command writes only `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json`, keeps all other keys, then runs the same check as `npm run release:check` and prints the result. It exits 0 only when that check passes. It refuses `<`, `>`, placeholder addresses such as `example.com` or `test@...`, and template notes such as `the law you choose`. While a value is empty, the build writes a hidden marker comment for it in each of the 3 bilingual legal pages (English and Chinese together), so `npm run release:check` lists 6 marker comments (2 per page): only the support-email token and the governing-law token. If the file changed, paste this into the Freebuff coding chat:
```bash
git add legal-tokens.json
git commit -m "Fill legal tokens for 1.0.1"
git push origin release/1.0.1-integration
```
If push asks for a login, use the connected GitHub push.
4. **Check the legal values. (coding chat)** Paste:
```bash
node -e "const t=require('./legal-tokens.json'); console.log(t.CONTACT_EMAIL && t.GOVERNING_LAW ? 'TOKENS FILLED' : 'TOKENS EMPTY')"
```
Expect `TOKENS FILLED`.
5. **Check the release gate. (coding chat)** Paste:
```bash
npm run release:check
```
Expect exit 0 and `RELEASE STRING CHECK PASSED`. It rebuilds `dist/` (site files) as the app build.
6. **Check the app on your iPhone. (you tap)** Tap the NEON DODGE icon; the home screen must load. The App Store build is iPhone only and portrait only (an iPad portrait lock needs `UIRequiresFullScreen`, which iPadOS 26 ignores, so Apple can reject the build). Unverified: the code cannot check this. The `scripts/patch-ios-device-family.mjs` patch of `TARGETED_DEVICE_FAMILY`, called by `codemagic.yaml`, is proven against a fixture on Linux but is still unproven on a real Codemagic Mac build. Check the build log that the patch step ran and `npm run ios:precheck` passed.

## 2. The merge

7. **Merge into `main`. (coding chat)** Paste:
```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git merge --ff-only origin/main
git merge --no-ff origin/release/1.0.1-integration -m "Release 1.0.1"
git rev-parse HEAD
```
Write down the printed merge ID (commit hash). Tell the coding chat to report the merge ID and the `VERSION` line in step 11 back to you.
8. **Push `main` to GitHub. (coding chat)** Paste:
```bash
git push origin main
```
If GitHub asks for a login, use the connected GitHub push in the Freebuff app. Never paste a token. Unverified: push to `main` was not rehearsed.
9. **If the merge conflicts, (coding chat)** Paste:
```bash
git merge --abort
```
Stop. Do not resolve on the phone. Ask the coding chat. Do not deploy. Unverified: the conflict path was not rehearsed.

## 3. The deploy

10. **Check the database link. (you tap)** In the Freebuff app open Sites → NEON DODGE → production settings. Confirm the `DB` database link. The production database name or ID is shown on this screen. `hosting/manifest.json` holds no database name or ID, so take the real name or ID from this screen if the coding chat asks for it. Do not type SQL or shell commands on the phone.

    **Migrations (database changes).** No manual SQL step is needed for a normal deploy: the Worker (`ensureSchema` in `hosting/worker.js`) creates and upgrades the schema on the first API request. Unverified on a live database; only a local database was tested.

    `migrations/` has 11 files on this branch:

    - New database: run all 11 files in order.
    - Existing database: run 9 of the 11 files. Skip `0004_run_tickets.sql` and `0006_steady.sql`, because they run `ALTER TABLE scores ADD COLUMN` and fail with `duplicate column name` when the column already exists.
    - `0011_duel_seat_grace.sql` is optional: the Worker's `ensureSchema` creates the same `rooms` table, indexes and columns on the first API request. Running the migration is harmless and only saves that first-request work. (`0011` may be skipped when the Worker has already run `ensureSchema`; running it changes nothing.)
    - `0008_rate_limit.sql` and `0010_rate_limit_counters.sql` repeat the same `CREATE ... IF NOT EXISTS` for `rate_limit_counters`, so both are safe on a database that already has the table.

    If a manual SQL run is ever needed, the coding chat does it, not the phone. `wrangler` is not a dependency in `package.json`, so the coding chat installs it first in the Freebuff coding chat:
    ```bash
    npm install --no-save wrangler
    ```
    Existing database: 9 files (skip `0004` and `0006`). Paste into the Freebuff coding chat, and replace the placeholder with the database name or ID from Sites production settings:
    ```bash
    DB_NAME="<database name or ID from Sites production settings>"
    for f in migrations/00{01,02,03,05,07,08,09,10,11}_*.sql; do
      npx wrangler d1 execute "$DB_NAME" --remote --file="$f" || break
    done
    ```
    New database: all 11 files in order. Paste into the Freebuff coding chat:
    ```bash
    DB_NAME="<database name or ID from Sites production settings>"
    for f in migrations/*.sql; do
      npx wrangler d1 execute "$DB_NAME" --remote --file="$f" || break
    done
    ```
    Unverified: only a local database was tested; a remote run was not tested. A remote run also needs Cloudflare access for the coding chat. If it fails, stop. Do not repeat a half-applied SQL file.
11. **Build `main` LAST. (coding chat)** Paste:
```bash
git switch main
git merge --ff-only origin/main
npm ci
npm run build
grep -aE "^const VERSION" dist/sw.js
```
Write down `VERSION`. `npm run build` must be last. Do not run `release:check` after it; it replaces `dist/` with the app build. The coding chat must report the step 7 merge hash and this `VERSION` line back to you.
12. **Check production settings. (you tap)** In Sites production settings, confirm the `DB` database link and `*/10 * * * *` cleanup timer. Unverified: not in the code. If missing, do not deploy.
13. **Deploy production. (you tap)** In Freebuff: Sites → NEON DODGE → production → deploy from `hosting/manifest.json` (the deploy file). Do not use `wrangler deploy` on the live Worker. Unverified: only a local test run exists.

## 4. Smoke test after deploy

Live results are unverified; expected values come from the local test run.

14. **Home URL. (coding chat)** Paste:
```bash
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/
```
Expect `HTTP 200`; open in Safari and see Home with Play. Unverified live.
15. **Scores URL. (coding chat)** Paste:
```bash
curl -fsS "https://neon-dodge-2xp8rz.freebuff.site/api/scores?period=all"
```
Expect HTTP 200 (OK) data with `rows` and `total`. Unverified live.
16. **Support URL. (coding chat)** Paste:
```bash
curl -fsSL -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/support.html
curl -fsSL https://neon-dodge-2xp8rz.freebuff.site/support.html | grep -F '{{' && echo "PLACEHOLDERS FOUND" || echo "No placeholders"
```
Expect redirect to `/support`, then `HTTP 200`, real email and law, `No placeholders`. Unverified live; local returned 307 then 200.
17. **Service worker (offline cache file) version. (coding chat)** Paste:
```bash
curl -fsS https://neon-dodge-2xp8rz.freebuff.site/sw.js | grep -aE "^const VERSION"
grep -aE "^const VERSION" dist/sw.js
```
Expect HTTP 200 and both `VERSION` lines match step 11. Unverified live.

## 5. If it goes wrong

18. **Safe move 1: deploy the previous build. (coding chat)** Replace `<merge-commit>` with the step 7 hash. Paste:
```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git merge --ff-only origin/main
git revert -m 1 <merge-commit> --no-edit
npm ci
npm run build
git push origin main
```
Then deploy again from `hosting/manifest.json` (step 13) and smoke test. Unverified: undo not tested end to end.
19. **Safe move 2: do not touch the production database. (you)** Do not touch the database linked to the `DB` binding in Sites production settings. Do not delete, reset, import or rerun SQL (database commands). Leave its data as is.
20. **Who to ask. (you)** Ask the coding chat in Freebuff; send the step number and exact error. For Sites platform or billing errors, contact Freebuff support. Unverified: not in the code.

## 6. Do not do this

- Do not rerun old migrations, especially `0004` and `0006` on the existing database.
- Do not type shell commands on the phone; paste command blocks into the Freebuff coding chat.
- Do not edit `dist/` by hand.
- Do not deploy a second time without running `npm run build` first.
