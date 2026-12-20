# Clean room step 5 - Release day dry run

Read `docs/RELEASE-DAY-1.0.1.md` and walked each step without merging to `main`, without deploying, and without touching `legal-tokens.json`.

## Step 1 - Fill the two legal values

- The file name, field names, example shape and `release:check` instructions match `scripts/check-release-strings.mjs`.
- The pass line matches the script text: `RELEASE STRING CHECK PASSED ... no __neonDodge, DEV panel, cheat strings or unfilled placeholders.`
- There is no `[support email]` text left in the legal pages. Filling `CONTACT_EMAIL` and `GOVERNING_LAW` is enough.
- Problem in this workspace: plain `git push origin feature/release-merge` failed with `fatal: could not read Username for 'https://github.com'`. The connected GitHub push worked. Plain `git fetch origin` also did not update the remote branch list here because no fetch refspec is set. Before release day, check that the owner's push command works, or use the Freebuff connected GitHub push.

## Step 2 - Build and deploy the site

- `npm run build` is clear and passed in the fresh clone.
- `hosting/manifest.json` exists. It has entrypoint `worker.js`, module `leaderboard-rules.js`, `assetsDirectory: "../dist"` and `spa: true`.
- Deploy was not run. The live URL returned `HTTP 200` during the check.
- Note: this step deploys before step 3 merges to `main`. Live will show the release before `main` has the merge. If the merge fails, live is ahead of `main`.

## Step 3 - Merge the release branch into main

- Commands are clear. `main` is at `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516` and is an ancestor of the release head `19c5f1f`, so the merge has no expected conflict.
- The same push auth warning from step 1 applies to `git push origin main`.

## Step 4 - Capture the final store screenshots

This step is wrong or incomplete:

1. The capture script makes slots 6, 8, 9 and 10 only. Slots 1 to 5 and 7 (12 PNGs) still come from the old build `4b39eed` and are being remade by another chat. The guide has no step to bring those 12 files in.
2. After this step the folder can hold a mixed set: 8 new files from the release build and 12 old files from `4b39eed`.
3. The size check command lists only the 8 new files, not all 20.
4. The guide does not say to commit and push the new screenshots after capture.
5. `store/screenshots-final/README.md` and `SHOT-LIST.md` still name build `4b39eed`, not the release head.

## Step 5 - Check the live support page and a real save

- The two `curl` commands are valid. Expect `HTTP 200` and `No placeholders`.
- Small note: if `curl` fails, `grep` gets empty input and the `|| echo "No placeholders"` line can still print. The HTTP check just before it catches that.
- The Safari save check is clear: change a value, close the tab, open the live URL, confirm the value is still there.

## Step 6 - Roll back if needed

- The previous `main` commit `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516` is correct.
- `git reset --hard`, `git push --force-with-lease origin main`, `npm run build`, then deploy again is a valid rollback.
- Same push auth warning: plain `git push --force-with-lease` needs working push access. The connected GitHub push tool cannot force push.

## If it goes wrong

- The list is clear. Red gate, wrong screenshot size, blank screen and lost save all have actions.
- No `[support email]` text exists in the pages, so the red-gate advice to fix the two `legal-tokens.json` fields is enough for the known placeholders.
