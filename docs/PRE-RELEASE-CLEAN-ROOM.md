# Pre-release clean room - NEON DODGE 1.0.1

- Date: 2026-12-20
- Current head: `release/1.0.1-integration`. The `feature/release-merge` lines below are kept as the record of the 2026-12-20 snapshot.
- Release branch: `feature/release-merge`
- Current head: `b0dcab12d23bff243ecab09fe7679db4adb95dc2` (`b0dcab1`)
- Code head tested at the gate: `5135f053ed4f3948054f2756b8c9927e1d8f7286` (`5135f05`). The only later commit, `b0dcab1`, updates `docs/RELEASE-GATE-1.0.1.md`.
- Main before release: `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516` (checked with `git ls-remote origin refs/heads/main`)
- Verdict: code is ready. Release is no-go until the items at the end are done.

## Current state

1. Gate results are in `docs/RELEASE-GATE-1.0.1.md`. Build, typecheck, unit tests (392 tests, 392 passed), full vitest (109 files, 1258 tests, 1258 passed), browser checks (61 checks, 0 failures) and the store screenshot check (20/20 PNGs) pass. `npm run release:check` exits 1 only because of the 6 allowed legal placeholders.
2. Unit tests at `b0dcab1` were rerun for this doc update: `npm run test:unit` passed 392 of 392.
3. Browser checks: 61 checks, 0 failures (`qa/en-only-audit.mjs` 28 checks, `qa/boot-guard-check.mjs` 33 checks), per the gate doc. Extra browser tests are listed there too. The text-scale layout check is recorded in the gate doc as a known 150% failure on `595485c`; its fix is on a separate branch and is not in `feature/release-merge` at `b0dcab1`.
4. Store screenshots: `store/screenshots-final/` has 20 PNGs (10 phone at 1320 x 2868, 10 iPad at 2048 x 2732). They were captured from build `79a9f3519611f9c8a97a94cb0eb9b5d7666fdcc7` (`79a9f35`). `npm run store:shots:check` passes at `b0dcab1`: names, sizes and 20/20 SHA-256 values match `docs/store-screenshots-upload-1.0.1.md`.
5. `store/screenshots-final/README.md`, `store/screenshots-final/SHOT-LIST.md`, `store/README.md` and `docs/store-screenshots-upload-1.0.1.md` name source build `79a9f35` for the current upload set.
6. Capture script: `scripts/capture-store-slots.mjs` captures all 10 slots (20 PNGs) in one run.
7. Earlier clean room rehearsal at `19c5f1f` (fresh clone, dist scan, service worker version): the step files are in `docs/clean-room/`. Their clone, dist list, unit count (389 at that time) and service worker version describe that rehearsal head only. Current gate numbers are in `docs/RELEASE-GATE-1.0.1.md`.

## Still open

1. The 2 legal values remain empty in `legal-tokens.json` (`CONTACT_EMAIL` and `GOVERNING_LAW`). They are allowed until filled. The build writes 6 marker comments in the three bilingual legal pages (English and Chinese together), 2 per page: the support-email token and the governing-law token. `npm run release:check` still exits 1 for these 6 marker comments only.
2. Release day: merge `release/1.0.1-integration` into `main`, build and deploy from `main`, then re-capture all 20 screenshots from the merged `main` build with `scripts/capture-store-slots.mjs`, update the build hash in `store/screenshots-final/README.md` and `SHOT-LIST.md`, update the byte sizes and SHA-256 table in `docs/store-screenshots-upload-1.0.1.md`, and run `npm run store:shots:check`. See `docs/RELEASE-DAY-1.0.1.md` step 6. The current 20 PNGs come from `79a9f35`, not from the final `main` merge commit.
3. Push access: plain `git push` failed in this workspace with no GitHub username, and plain `git fetch origin` did not update the remote branch list. The connected GitHub push worked. Check push access on release day (step 1 of the release-day guide).
4. No merge to `main` and no deploy were done.

## What must be done before submit

1. Check push access (release-day step 1).
2. Fill `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json` on `release/1.0.1-integration`, run `npm run release:check` until it prints `RELEASE STRING CHECK PASSED`, commit and push.
3. Merge `release/1.0.1-integration` into `main` with owner approval. Keep the previous `main` commit `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516` and the new merge commit hash for rollback.
4. Build from `main` and deploy production from `hosting/manifest.json`. Check the live home page returns HTTP 200 and the live update file version matches `dist/sw.js`.
5. Check the live support page returns HTTP 200 with the real email and law and no `{{` text. On a real iPhone in Safari, change a saved value, close the tab, open the site again, and confirm the value is still there.
6. Capture all 20 screenshots from the merged `main` build with `node scripts/capture-store-slots.mjs --out store/screenshots-next`, check the 20 files and sizes, copy them into `store/screenshots-final/`, update the build hash in `README.md` and `SHOT-LIST.md`, update the byte sizes and SHA-256 values in `docs/store-screenshots-upload-1.0.1.md`, and run `npm run store:shots:check`. Commit and push.
7. Upload the final 10 iPhone screenshots and finish the App Store Connect checks. The App Store build is iPhone only and portrait only, so the 10 iPad PNGs stay for a future iPad build (an iPad portrait lock needs `UIRequiresFullScreen`, which iPadOS 26 ignores, so Apple can reject the build).
