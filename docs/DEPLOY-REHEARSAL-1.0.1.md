# Deploy Rehearsal 1.0.1 — Phone Runbook

Date: 2026-12-21 (UTC).

Dry run result: PASS. This page was tested end to end in a scratch worktree of `feature/release-merge` at `7d886064aa44312d7ab15069d04469d21e720397`, with fake legal values, a scratch `main` branch, a local D1 database and a local Worker. Nothing was deployed. No live database or live Worker was touched. No fake value was committed or pushed. The fake values were `support@example.com` and `California, USA`.

Real state to keep: `origin/main` stays `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516` until you approve the merge. That hash is the rollback base. The deploy blockers from the earlier rehearsal are fixed on `7e5cc93` and are in this head.

Who does what:

- You (RIGBY) on the phone: edit `legal-tokens.json` in the Freebuff editor, approve the merge in chat, confirm the D1 binding in the site dashboard, deploy production in the Freebuff Sites tools, and check the live site in Safari.
- The coding chat: run the command blocks. Push with the connected GitHub push in Freebuff. Do not use plain `git push` if it asks for a user name or token. Do not paste a token in chat.

## The ordered steps

1. **Check the branches and the rollback base (coding chat).**

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git rev-parse origin/release/1.0.1-integration
git rev-parse origin/main
```

Expect `origin/main` = `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`. Expect `origin/release/1.0.1-integration` at the release head or later. Write down `origin/main` for rollback.

If this fails: stop. Do not merge. Ask the coding chat to check fetch and push access first.

2. **Install on the release branch (coding chat).**

```bash
git switch release/1.0.1-integration
git merge --ff-only origin/release/1.0.1-integration
npm ci
```

Dry run: exit 0 in 8 s.

If this fails: stop. Do not continue with a dirty or old tree. Report the full error.

3. **Fill the two legal values (you, in the Freebuff editor).**

Open `legal-tokens.json`. Put your real support email in `CONTACT_EMAIL`. Put the law that governs the game in `GOVERNING_LAW`. Keep the quotes and the comma. Save the file.

```json
{
  "CONTACT_EMAIL": "your real support email",
  "GOVERNING_LAW": "your governing law"
}
```

There is no environment override. The build reads only this file. Dry run used fake values `support@example.com` and `California, USA`.

If this fails: reopen the file and check the quotes and the comma. The JSON must be valid.

4. **Run the release string check (coding chat).**

```bash
npm run release:check
```

Expect exit 0 and:

```text
RELEASE STRING CHECK PASSED: scanned 42 files in dist; DEV tools OFF; no __neonDodge, DEV panel, cheat strings or unfilled placeholders.
```

Dry run: 9 s. This command rebuilds `dist/` as the Capacitor build, so step 8 must run `npm run build` last.

If `{{CONTACT_EMAIL}}` or `{{GOVERNING_LAW}}` is listed: save the file and run again. For any other red line: stop and send the full output.

5. **Save and push the legal values on `release/1.0.1-integration` (coding chat).**

```bash
git add legal-tokens.json
git commit -m "Fill legal tokens for 1.0.1"
```

Push `release/1.0.1-integration` with the connected GitHub push in Freebuff. Plain `git push origin release/1.0.1-integration` is also fine if it works. Do this before step 6: `git switch main` refuses to overwrite an uncommitted `legal-tokens.json`. The dry run did not commit the fake file; it had to restore the file before the switch and add the fake values again for the build.

If this fails: use the connected GitHub push. Do not paste a token. Do not merge until the push succeeds.

6. **Approve the merge, then merge `--no-ff` into `main` (you approve; coding chat runs the commands).**

You: post `Merge release/1.0.1-integration into main now. I approve this merge.` in the Freebuff chat.

Coding chat:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git merge --ff-only origin/main
git merge --no-ff origin/release/1.0.1-integration -m "Release 1.0.1"
git rev-parse HEAD
```

Write down the merge commit hash for rollback. Push `main` with the connected GitHub push. Dry run (scratch `main`): merge commit `e4c8ec44e79fad95a5db5e5fb9b41eff6acd3eef`, no conflicts.

If this fails: stop. Do not deploy. Keep `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516` as the rollback base. Resolve conflicts before any push.

7. **Migrations on D1 (optional; use a computer or the Cloudflare dashboard).**

The Worker `ensureSchema` creates or upgrades the schema on the first API request, so a normal deploy does not need migrations. Dry run on a fresh local D1: all 11 files passed in order, exit 0 each:

`migrations/0001_scores.sql`, `0002_quick.sql`, `0003_reports.sql`, `0004_run_tickets.sql`, `0005_ugc_names.sql`, `0006_steady.sql`, `0007_duel_uses.sql`, `0008_rate_limit.sql`, `0009_moderation_hide.sql`, `0010_rate_limit_counters.sql`, `0011_duel_seat_grace.sql`.

The local test command was `npx wrangler d1 execute DB --local --file=<file> --config <temp-config>` for each file in that order. This needs a computer with wrangler and a config that has the `DB` binding. On a phone, skip this step. `0011_duel_seat_grace.sql` is optional; the Worker `ensureSchema` adds the three room columns and the two room indexes on the first API request.

On an existing database, do not re-apply `0004_run_tickets.sql` or `0006_steady.sql`: they fail with `duplicate column name`. Nothing was applied to the live database in this dry run.

If this fails: do not repeat a half-applied SQL file. The Worker schema setup is the fallback. Ask the coding chat before any real D1 change.

8. **Build `main` LAST (coding chat).**

```bash
git switch main
git merge --ff-only origin/main
npm ci
npm run build
grep -aE "^const VERSION" dist/sw.js
node scripts/check-release-strings.mjs --dir dist
```

Dry run: build 10 s, `const VERSION = '75c1f484567b1d0c';`, `<meta name="neon-build-dev-tools" content="off">`, scan exit 0. With your real legal values the `VERSION` hash can be different; write down the line printed here. `npm run build` must be the last build before deploy. Do not run `npm run release:check` after it, because that replaces `dist/` with the Capacitor build.

If this fails: stop. Do not deploy. Send the build or scan output.

9. **Check the manifest and the D1 binding (coding chat + you in the site dashboard).**

Coding chat:

```bash
test -f hosting/worker.js && test -f hosting/leaderboard-rules.js && test -f hosting/duel-powerups.js && test -f hosting/worker-internals.js && test -d dist && echo "manifest files present"
node -e "const fs=require('fs'),path=require('path');const m=JSON.parse(fs.readFileSync('hosting/manifest.json','utf8'));for(const x of m.modules){const p=path.join('hosting',x.path);console.log(x.path,fs.existsSync(p)?'listed':'MISSING')};const a=path.resolve('hosting',m.assetsDirectory);console.log('assets',fs.existsSync(a)?'present':'MISSING',a)"
```

Expect `manifest files present`, all four modules (`worker.js`, `leaderboard-rules.js`, `duel-powerups.js`, `worker-internals.js`) `listed`, and assets `present`. The `assetsDirectory` `../dist` is relative to `hosting/`.

You, in the Freebuff app Sites production settings (and the Cloudflare dashboard if shown):

- Confirm the Worker has a D1 binding named `DB` for production, connected to the production NEON DODGE database (the one that serves https://neon-dodge-2xp8rz.freebuff.site).
- Confirm the cron trigger `*/10 * * * *` is attached to the Worker. It runs cleanup; the Sites manifest cannot declare it (see `HOSTING.md`).

The deploy manifest cannot carry the binding. What the dry run showed: `wrangler deploy --dry-run` with the repo `hosting/wrangler.toml` exits 0 and prints `No bindings found.` It does NOT warn about the missing DB binding. A dry run with a config that has `[[d1_databases]] binding = "DB"` shows `env.DB ... D1 Database` and `env.ASSETS` and exits 0. A dry run alone does not prove the binding is attached.

If the `DB` binding or cron is missing: do not deploy. Attach it in the site or Cloudflare dashboard first, then deploy.

10. **Deploy production from `hosting/manifest.json` (you, in the Freebuff app).**

In Freebuff, open Sites, pick NEON DODGE, choose production, and deploy `hosting/manifest.json`. Or paste this in the Freebuff chat: `Deploy the site to production with hosting/manifest.json.` Do not run `wrangler deploy` against the live Worker.

If this fails: stop and send the full error. Do not retry with `wrangler deploy`. The old site stays live until a deploy succeeds.

11. **Smoke the live site (coding chat; read only) and check on your phone (you).**

Coding chat:

```bash
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" "https://neon-dodge-2xp8rz.freebuff.site/api/scores?period=all"
curl -fsSL -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/support.html
curl -fsS https://neon-dodge-2xp8rz.freebuff.site/sw.js | grep -aE "^const VERSION"
curl -fsSL https://neon-dodge-2xp8rz.freebuff.site/support.html | grep -F '{{' || echo "No placeholders"
```

Expected status codes (seen on the local Worker in the dry run):

| URL | Status | Notes |
| --- | --- | --- |
| `/` | 200 | HTML shell served. |
| `/api/scores?period=all` | 200 | `{"rows":[],"total":0}` on an empty local D1. |
| `/support.html` | 307 to `/support`, then 200 with `-L` | Local Worker redirected to `/support`, which returned 200 with the fake email and law and no placeholders. |
| `/support` | 200 | Support page served. |
| `/sw.js` | 200 | `const VERSION` must match step 8. Dry run: `75c1f484567b1d0c` matched `dist/sw.js`. |
| `/api/health` | 404 | No health route. Do not use it. |

Rate-limit proof from the dry run: 20 `POST /api/runs/start` calls returned HTTP 200; call 21 returned HTTP 429 `{"ok":false,"error":"rate_limited"}` with the `retry-after` header (limit 20 per 60 s per IP). Do not post fake scores or reports to the live database.

You: open https://neon-dodge-2xp8rz.freebuff.site/ in Safari. Check that the home screen loads. Open https://neon-dodge-2xp8rz.freebuff.site/support.html and check that your real email and law show. Play one run or change one saved setting, close the tab, open the link again, and check that the value stays.

If this fails: if `/`, `/api/scores?period=all` or `/support.html` is not 200, if the support page shows placeholders, or if the live `VERSION` does not match step 8, roll back with step 12. Send the command output and a screenshot.

12. **Roll back if needed.**

Previous `main`: `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`. Coding chat:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git reset --hard 9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516
git push --force-with-lease origin main
npm run build
```

If `git push --force-with-lease` fails, do not force push. Undo with a new commit on `main` instead, using the merge hash from step 6:

```bash
git switch main
git merge --ff-only origin/main
git revert -m 1 <merge-commit> --no-edit
npm run build
```

Push `main` with the connected GitHub push (or plain `git push origin main` if it works). Then you: deploy production again from `hosting/manifest.json` in the Freebuff Sites tools. Check that `/` returns 200, `/support.html` returns 200, and the live `VERSION` matches `dist/sw.js`.

If this fails: stop and report. Do not repeat the force push.

## What RIGBY must do by hand

- Edit `legal-tokens.json` in the Freebuff editor with the real support email and governing law. Save it. This is the only way to fill the tokens; there is no environment override.
- Post the merge approval in the Freebuff chat.
- In the Freebuff Sites production settings / Cloudflare dashboard: confirm the Worker has the `DB` D1 binding (the production database) and the `*/10 * * * *` cron trigger. The deploy manifest cannot carry the binding, and `wrangler deploy --dry-run` does not warn when it is missing.
- Deploy production from `hosting/manifest.json` in the Freebuff Sites tools.
- Check the live site in Safari: home screen loads, support page shows the real email and law, a saved value stays after reload.
- Everything else (commands, git commit and push, `npm ci`, `npm run release:check`, migrations if any, `npm run build`, dry run) needs a computer or the coding chat. Use the coding chat for terminal commands and the connected GitHub push. The phone itself cannot run `wrangler` or git commands with stored credentials.

## Still unknown

- The production D1 database name and ID are not in the repo. Confirm the `DB` binding in the site dashboard.
- The live deploy runs in the Freebuff Sites tools, not in this environment. The dry run used `wrangler deploy --dry-run` with a local config that has the `DB` binding; the real Sites deploy must keep that binding.
- The live `VERSION` hash can differ from the dry run value `75c1f484567b1d0c` because the dry run used fake legal values.
- Whether production `/support.html` returns 200 directly or 307 to `/support` was not checked live. On the local Worker it returned 307 to `/support`, which returned 200. `curl -L` covers both.
- The real-device checks in `docs/RELEASE-GATE-1.0.1.md` still need a real phone after deploy.
