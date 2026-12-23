# Clean room step 5 - Release day dry run

The dry run was first done at `19c5f1f` against the earlier release-day guide. The guide has since been corrected and is now `docs/RELEASE-DAY-1.0.1.md`. Current gate results are in `docs/RELEASE-GATE-1.0.1.md`.

## Current state of the guide

- **Order:** step 3 merges `release/1.0.1-integration` into `main` first, step 4 builds and deploys from `main`, and step 6 captures the 20 screenshots from the merged `main` build. The earlier guide deployed before the merge; that is fixed.
- **Main before release:** `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516` (checked with `git ls-remote origin refs/heads/main`). It is an ancestor of the current release head `b0dcab1`, so the merge has no expected conflict.
- **Legal values:** `legal-tokens.json` still has empty `CONTACT_EMAIL` and `GOVERNING_LAW`. Filling both is enough; there is no `[support email]` text in the legal pages. Until they are filled, `npm run release:check` exits 1 only for the 6 allowed placeholders.
- **Store screenshots:** `scripts/capture-store-slots.mjs` now captures all 10 slots (20 PNGs) in one run. Step 6 checks all 20 files and sizes, copies them into `store/screenshots-final/`, updates the build hash in `README.md` and `SHOT-LIST.md`, updates the byte sizes and SHA-256 table in `docs/store-screenshots-upload-1.0.1.md`, and runs `npm run store:shots:check`. The commit and push step is included.
- **Push access:** plain `git push origin feature/release-merge` failed in this workspace with `could not read Username for 'https://github.com'`. The connected GitHub push worked. Plain `git fetch origin` did not update the remote branch list because no fetch refspec is set; the guide uses `git fetch origin '+refs/heads/*:refs/remotes/origin/*'`. Check push access on release day (step 1).
- **Rollback:** the previous `main` commit is `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`. `git reset --hard`, `git push --force-with-lease origin main`, `npm run build`, then deploy again is the rollback. The connected GitHub push cannot force push, so use the revert-with-a-new-commit path from step 7 if force push fails.
- **Live checks:** the `curl` commands in step 4 and step 5 check HTTP 200 and the update-file version match. A failed `curl` can let `grep` print `No placeholders` from empty input; the HTTP check before it catches that.
- **Not done in this workspace:** the merge to `main`, the deploy, filling `legal-tokens.json`, and capturing the final screenshots from `main`. Step 6 is the release-day step.

## If it goes wrong

- Red gate, wrong screenshot size, blank screen and lost save all have actions in the guide.
- No `[support email]` text exists in the pages, so the red-gate advice to fix the two `legal-tokens.json` fields covers the known placeholders.
