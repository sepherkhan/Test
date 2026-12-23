# Release Runbook 1.0.1 — Phone Only

You are RIGBY. Only you merge and deploy. Paste each block into Freebuff chat. Stop if a check fails.

## 1. Before you start

1. **Get the release code (branch).** Paste:
```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch feature/release-merge
git merge --ff-only origin/feature/release-merge
```
2. **Install the tools (dependencies).** Paste:
```bash
npm ci
```
3. **Fill the 6 legal values if empty.** Open `legal-tokens.json` in Freebuff. Fill `CONTACT_EMAIL` with your support email and `GOVERNING_LAW` with your law; save. These 2 values fill 6 spots (3 pages, 2 each). If changed, paste:
```bash
git add legal-tokens.json
git commit -m "Fill legal tokens for 1.0.1"
git push origin feature/release-merge
```
If push asks for a login, use the connected GitHub push.
4. **Check the legal values.** Paste:
```bash
node -e "const t=require('./legal-tokens.json'); console.log(t.CONTACT_EMAIL && t.GOVERNING_LAW ? 'TOKENS FILLED' : 'TOKENS EMPTY')"
```
Expect `TOKENS FILLED`.
5. **Check the release gate.** Paste:
```bash
npm run release:check
```
Expect exit 0 and `RELEASE STRING CHECK PASSED`. It rebuilds `dist/` (site files) as the app build.
6. **Check the app on your iPhone.** Tap the NEON DODGE icon; the home screen must load. The App Store build is iPhone only and portrait only (an iPad portrait lock needs `UIRequiresFullScreen`, which iPadOS 26 ignores, so Apple can reject the build). Unverified: the code cannot check this.

## 2. The merge

7. **Merge into `main`.** Paste:
```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git merge --ff-only origin/main
git merge --no-ff origin/feature/release-merge -m "Release 1.0.1"
git rev-parse HEAD
```
Write down the printed merge ID (commit hash).
8. **Push `main` to GitHub.** Paste:
```bash
git push origin main
```
If GitHub asks for a login, use the connected push. Never paste a token. Unverified: push to `main` was not rehearsed.
9. **If the merge conflicts**, paste:
```bash
git merge --abort
```
Stop. Do not resolve on the phone. Ask the coding chat. Do not deploy. Unverified: the conflict path was not rehearsed.

## 3. The deploy

10. **Apply the database changes (migrations) in order** to the production database in `hosting/manifest.json`. On an existing database, do not rerun `0004_run_tickets.sql` or `0006_steady.sql` (`duplicate column name`). Paste:
```bash
for f in migrations/00{01,02,03,05,07,08,09,10}_*.sql; do
  npx wrangler d1 execute "the production database in hosting/manifest.json" --remote --file="$f" || break
done
```
New database: run all ten in order. Unverified: only a local database was tested.
11. **Build `main` LAST.** Paste:
```bash
git switch main
git merge --ff-only origin/main
npm ci
npm run build
grep -aE "^const VERSION" dist/sw.js
```
Write down `VERSION`. `npm run build` must be last. Do not run `release:check` after it; it replaces `dist/` with the app build.
12. **Check production settings.** In Sites production settings, confirm the `DB` database link and `*/10 * * * *` cleanup timer. Unverified: not in the code. If missing, do not deploy.
13. **Deploy production.** In Freebuff: Sites → NEON DODGE → production → deploy from `hosting/manifest.json` (the deploy file). Do not use `wrangler deploy` on the live Worker. Unverified: only a local test run exists.

## 4. Smoke test after deploy

Live results are unverified; expected values come from the local test run.

14. **Home URL.** Paste:
```bash
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/
```
Expect `HTTP 200`; open in Safari and see Home with Play. Unverified live.
15. **Scores URL.** Paste:
```bash
curl -fsS "https://neon-dodge-2xp8rz.freebuff.site/api/scores?period=all"
```
Expect HTTP 200 (OK) data with `rows` and `total`. Unverified live.
16. **Support URL.** Paste:
```bash
curl -fsSL -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/support.html
curl -fsSL https://neon-dodge-2xp8rz.freebuff.site/support.html | grep -F '{{' && echo "PLACEHOLDERS FOUND" || echo "No placeholders"
```
Expect redirect to `/support`, then `HTTP 200`, real email and law, `No placeholders`. Unverified live; local returned 307 then 200.
17. **Service worker (offline cache file) version.** Paste:
```bash
curl -fsS https://neon-dodge-2xp8rz.freebuff.site/sw.js | grep -aE "^const VERSION"
grep -aE "^const VERSION" dist/sw.js
```
Expect HTTP 200 and both `VERSION` lines match step 11. Unverified live.

## 5. If it goes wrong

18. **Safe move 1: deploy the previous build.** Replace `<merge-commit>` with the step 7 hash. Paste:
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
19. **Safe move 2: do not touch the production database in `hosting/manifest.json`.** Do not delete, reset, import or rerun SQL (database commands). Leave its data as is.
20. **Who to ask.** Ask the coding chat in Freebuff; send the step number and exact error. For Sites platform or billing errors, contact Freebuff support. Unverified: not in the code.

## 6. Do not do this

- Do not rerun old migrations, especially `0004` and `0006` on the existing database.
- Do not edit `dist/` by hand.
- Do not deploy a second time without running `npm run build` first.
