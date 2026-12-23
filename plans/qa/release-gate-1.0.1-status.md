# Release Gate 1.0.1 — Status

- Branch: `feature/release-merge`.
- Tested head: `fc48ebbc73d9565be25baa7fd532cb203453bd65` (Duel seat grace, server-only scores and bounded quick cleanup). The doc commit that records this gate is on top of the tested head; no source file changed after it.
- `main`: `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`, unchanged. Nothing was deployed. No migration was applied to the live database.
- Change on this head: 60 s Duel seat grace with `last_seen`, `owner_last_seen` and `guest_last_seen`; rejoin restores score and role; the server decides the result; bounded lazy cleanup in `POST /api/quick/join` (batch limit 50). New file `migrations/0011_duel_seat_grace.sql`. The Worker `ensureSchema` adds the same three columns and the same two indexes on the first API request, so 0011 is optional on deploy day.

## Gate numbers on `fc48ebb`

| Check | Result |
| --- | --- |
| Plain build | Pass (3.31 s) |
| Dev build (`VITE_DEV_TOOLS=1`) | Pass (3.67 s); no circular chunk warning |
| Typecheck | Pass |
| Unit tests | 409 tests, 409 passed, 0 failed |
| Full vitest (`NODE_OPTIONS=--max-old-space-size=4096`, `--maxWorkers=4`, `--testTimeout=15000`) | 111 files, 1275 tests, 1275 passed |
| Store screenshot check | 20/20 PNGs |
| en-only-audit | 28 checks, 0 failures |
| boot-guard-check | 51 checks, 0 failures |
| Browser suite | 60/60 exit 0. `low-end-perf-mode.mjs` pass (52 s, 320 assertions, baseline max 151); `juice-pass.mjs` pass alone (7 s, 25 assertions); `pwa-offline.mjs` pass (69 s, 51 checks); `text-scale.mjs` pass (8508 element checks, 1494 control checks, 3858 text checks, 271 meta assertions); `save-backup-e2e.mjs` pass (70 checks); `settings-a11y.mjs` pass (188 checks). No parallel flake; no standalone rerun needed. |
| `release:check` | Exit 1, only the 6 allowed legal placeholders |

## Still red and owner

- `release:check`: 6 marker comments (2 per page) in the three bilingual legal pages (`dist/privacy.html`, `dist/support.html`, `dist/terms.html`; English and Chinese together): only the support-email token `{{CONTACT_EMAIL}}` and the governing-law token `{{GOVERNING_LAW}}`. Owner: RIGBY fills `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json`.
- No other gate check is red.

## Steps still needed before `main` can merge and deploy

1. RIGBY fills `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json` and commits the change on `release/1.0.1-integration`.
2. The coding chat reruns `npm run release:check` and confirms it passes with no placeholders.
3. RIGBY approves the merge to `main`. The coding chat merges `release/1.0.1-integration` into `main` (rollback base `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`) and pushes `main`.
4. The coding chat builds `main` and RIGBY deploys production with `hosting/manifest.json` (steps in `docs/RELEASE-DAY-1.0.1.md`).
5. On deploy day, apply the D1 migrations in order, 0001 to 0010. `migrations/0011_duel_seat_grace.sql` (the Duel seat grace work) is optional because the Worker `ensureSchema` adds the same three columns and two indexes on the first API request.
6. After deploy, check the live site: no legal placeholders, save keeps progress, Duel seat grace holds a silent seat for 60 s and returns score and role on rejoin, the server decides the result, and the rate limit returns 429 across isolates. Do the real-device checks in `docs/RELEASE-GATE-1.0.1.md`.
