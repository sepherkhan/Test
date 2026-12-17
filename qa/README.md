# Live proofs (deploy day)

`qa/live-proofs.mjs` runs read-only checks against a deployed NEON DODGE build.
It prints `PASS`, `FAIL`, or `SKIP` for each check, then a summary and the
skipped list. Exit code is 1 if any check fails.

## Run

```sh
# once per checkout, if Playwright is not installed yet
npm install
npx playwright install chromium

# default BASE_URL is https://neon-dodge-2xp8rz.freebuff.site
node qa/live-proofs.mjs

# any preview or staging URL
BASE_URL=http://127.0.0.1:4173 node qa/live-proofs.mjs
```

## Safety and state notes

- The script uses fresh browser contexts and only writes localStorage inside
  them. It does not reset saves, claim rewards, submit scores, or edit
  production data.
- Checks 05b and 6 need boss progress. A fresh context has L15/L30/L45/L60/L75
  locked or uncleared, so they print `SKIP` with that reason. Locked level tiles
  intentionally show no boss mark.
- Check 8 checks the season title format (`Season N` / `第 N 赛季`) and the six
  fixed Season 1 tier thresholds. The visible season number follows the date.
- Check 12 creates one temporary duel room and leaves it at the end. It takes
  about 10 s because the computer-player button is gated. If the build has no
  duel lobby selectors, it prints `SKIP`.
- Check 13b sends one `POST /api/scores` with an invalid `runId`. The worker
  rejects it with `400 unknown_run` before any rate-limit or write step.
- Check 13c is opt-in. `LIVE_PROOF_BURST=1 node qa/live-proofs.mjs` sends a few
  read-only `GET` requests only (default 8; `LIVE_PROOF_BURST_COUNT` up to 12).
  It never submits scores. If the read endpoint shows no `429` or rate-limit
  headers, the check reports `SKIP` with that reason.
- A local preview (`localhost` / `127.0.0.1`) has no worker API. Board and API
  checks that need `/api/scores` report `SKIP` there. Any other base URL must
  answer `/api/scores` or the API checks fail.

## Local preview proof

```sh
npm run build
npm run preview -- --port 4173 --strictPort
# in another shell
BASE_URL=http://127.0.0.1:4173 node qa/live-proofs.mjs
```
