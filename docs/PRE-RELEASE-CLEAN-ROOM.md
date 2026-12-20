# Pre-release clean room - NEON DODGE 1.0.1

- Summary (2026-12-20) fixed in docs: the order is now merge to main, deploy from main, then all 20 screenshots from one build; push access and the new failure lines are in the release-day guide.
- Still open (2026-12-20): fill the 6 legal placeholders; get slots 1 to 5 and 7 (12 PNGs) from the other chat; one capture script for all 10 slots; and confirm the owner's push login.

- Date: 2026-12-20
- Checked head: `19c5f1f7685f5710ec465851ea79c0f07d092f0c` (`feature/release-merge`)
- Main before release: `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`
- Verdict: code is ready. Release is no-go until the owner finishes the list below.

## What passed

1. Fresh clone from `https://github.com/sepherkhan/Test.git` into a temp folder. Checkout `feature/release-merge` at `19c5f1f`. The clone had no local or untracked files.
2. Fresh clone commands all passed:
   - `npm ci`: exit 0.
   - `npm run build`: exit 0, 172 modules, no circular warning.
   - `npm run typecheck`: exit 0.
   - `npm test`: exit 0. Unit tests: 389 tests, 389 passed. Vitest: 109 files, 1258 tests, 1258 passed.
3. Fresh build output audit: 42 files in `dist`. Searched for `CONTACT_EMAIL`, `GOVERNING_LAW`, `TODO`, `FIXME`, `lorem`, `example.com` and empty `href`. Only 6 hits, all the allowed legal placeholders:
   - `dist/privacy.html`: `CONTACT_EMAIL` 1, `GOVERNING_LAW` 1
   - `dist/support.html`: `CONTACT_EMAIL` 1, `GOVERNING_LAW` 1
   - `dist/terms.html`: `CONTACT_EMAIL` 1, `GOVERNING_LAW` 1
   - All other terms: 0 hits.
4. Update file and cache name bump with each build. The fresh build writes `sw.js` version `756eb473c5f5b5ce`, cache name `nd-shell-756eb473c5f5b5ce`. The live site update file has version `d51bc3a6f2f670e2`. The version is a hash of the build inputs, and `legal-tokens.json` is one of them. `node --test tests/pwa-build.test.mjs` passed (1 test).
5. Screenshots: all 20 PNG files exist on disk and on the branch, and disk contents match the branch. All 10 phone files are 1320 x 2868. All 10 iPad files are 2048 x 2732. No slot is missing as a file.
6. Earlier full gate on the same code (tested head `29d41d7`) passed: build, typecheck, unit, vitest, browser checks (61 checks, 0 failures). `npm run release:check` exited 1 with only the 6 allowed legal placeholders. The fresh dist audit found the same 6.

## What failed or is still open

1. The 6 legal placeholders are still in the build. They are allowed until the owner fills `legal-tokens.json`.
2. The screenshot set is not fully refreshed. `store/screenshots-final/README.md` and `SHOT-LIST.md` still say the 20 files come from old build `4b39eed`. Slots 1 to 5 and 7 (12 PNGs) are being remade by another chat and are not updated on this branch yet.
3. The capture script makes slots 6, 8, 9 and 10 only. There is no script in this repo for slots 1 to 5 and 7. The release-day guide now tells the coding chat to use the other chat's 12 PNGs from the same main build. A single script for all 10 slots is still open.
4. Push check: in this workspace plain `git push` failed with no GitHub username, and plain `git fetch origin` did not update the remote branch list. The connected GitHub push worked. The release-day guide now has a push-access step first, with fallbacks for a failed plain push and a failed rollback force push. The owner's push login still needs a real check on release day.
5. Fixed in docs on 2026-12-20: the release-day guide now merges to `main` first, deploys from `main`, then posts all 20 screenshots from the same build. It also checks all 20 sizes, updates the build hash in `README.md` and `SHOT-LIST.md`, adds the commit and push step, and covers replacing one wrong image.

## Exact commands used in the rehearsal

```bash
git clone https://github.com/sepherkhan/Test.git /tmp/neon-clean-room
cd /tmp/neon-clean-room
git checkout feature/release-merge
git rev-parse HEAD
npm ci
npm run build
npm run typecheck
npm test
find dist -type f | sort
node --test tests/pwa-build.test.mjs
```

Dist search used a Python scan over every `dist` text file for the terms above. Empty `href` covered `href=""`, `href=''` and `href=` with no value.

Other checks:

```bash
git ls-remote --heads origin
git merge-base --is-ancestor 9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516 HEAD
curl -fsS --max-time 15 https://neon-dodge-2xp8rz.freebuff.site/sw.js
```

No merge to `main` was done. No deploy was done. `legal-tokens.json` was not changed.

## What the owner must do before he can submit

1. Check push access first, as in release-day step 1. Confirm the connected GitHub push works and check the fallback for a failed plain push or force push.
2. Fill `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json` on `feature/release-merge`, run `npm run release:check`, and check it prints `RELEASE STRING CHECK PASSED`. Commit and push the file.
3. Merge `feature/release-merge` into `main` first, with the owner's go. Keep the previous `main` commit `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516` and the new merge commit hash for rollback.
4. Build from `main` and deploy production from `hosting/manifest.json` with the Freebuff Sites tools. Check the live home page returns HTTP 200 and the live update file version matches `dist/sw.js`.
5. Check that the live support page returns HTTP 200 with your real email and law and no `{{` text. On a real iPhone in Safari, change a saved value, close the tab, open the site again, and confirm the value is still there.
6. Get the other chat's 12 PNGs for slots 1 to 5 and 7 from the same `main` build. Run `node scripts/capture-store-slots.mjs --out store/screenshots-next` for slots 6, 8, 9 and 10. Check all 20 sizes, copy them into `store/screenshots-final/`, update the build hash in `README.md` and `SHOT-LIST.md`, and commit and push.
7. Upload the final 20 screenshots and finish the App Store Connect checks.
