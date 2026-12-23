# Release Day 1.0.1 — Owner Steps (iPhone)

This page is for the owner. You do not need to type terminal commands. Each command block is marked "For the coding chat". Paste it in the Freebuff chat, or ask the coding chat to run it. Only you can approve the merge to `main`.

## Two more fixes in 1.0.1

- **Leaderboard names:** hidden names no longer show in the remote list. If a list refresh fails, the last good list stays on screen instead of an empty list.
- **Game update:** the update line and reload wait for a safe point. An update does not cut off a run, the save-name choice, or a score upload. If an old cached file fails to load, the game reloads once and shows a clear screen with a button instead of a white screen.

## 1. Check push access first

Do this before any other step.

- **You:** paste this in the Freebuff chat: `Check push access for release 1.0.1.`
- **For the coding chat:** run:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git rev-parse origin/release/1.0.1-integration
git rev-parse origin/main
```

`origin/main` must be `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`. Confirm the connected GitHub push works on `release/1.0.1-integration`. The first real push is in step 2. If it fails, stop and fix access before the merge.

- If plain `git push` fails with `could not read Username`, do not use plain `git push`. Use the connected GitHub push in Freebuff for every push in this guide.
- If the rollback force push fails, do not force push. Use the undo-with-a-new-commit method in step 7 and push it with the connected GitHub push.
- Use the full `git fetch origin '+refs/heads/*:refs/remotes/origin/*'` line shown above. Plain `git fetch origin` can skip branch updates.

## 2. Fill the two legal values

1. **For the coding chat:** start on the release branch:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch release/1.0.1-integration
git merge --ff-only origin/release/1.0.1-integration
```

2. **You:** open `legal-tokens.json` in the Freebuff editor. Put your real support email in `CONTACT_EMAIL`. Put the law that governs the game in `GOVERNING_LAW`. Keep the quotes and the comma. Save the file.
3. **For the coding chat:** run:

```bash
npm run release:check
```

The last line must start with `RELEASE STRING CHECK PASSED` and must say `no ... unfilled placeholders`. If it lists `{{CONTACT_EMAIL}}` or `{{GOVERNING_LAW}}`, save the file and run the command again.

4. **For the coding chat:** save the two values in git:

```bash
git add legal-tokens.json
git commit -m "Fill legal tokens for 1.0.1"
```

Push `release/1.0.1-integration` with the connected GitHub push. Plain `git push origin release/1.0.1-integration` is also fine if it works.

## 3. Merge into main first

Why this order: the old guide deployed before the merge. That could put code live that was not in `main`. If the merge failed, live and `main` would not match. A rollback would not restore the live site, and screenshots could come from a different build. Do it in this order: merge to `main` first, deploy from `main` second, and post screenshots last.

1. **You:** paste this in the Freebuff chat: `Merge release/1.0.1-integration into main now. I approve this merge.` You are the only one who can approve this step.
2. **For the coding chat:** run:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git merge --ff-only origin/main
git merge --no-ff origin/release/1.0.1-integration -m "Release 1.0.1"
git rev-parse HEAD
```

Before this merge, `main` is at `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`. Keep that hash for rollback. Write down the new merge commit hash printed by `git rev-parse HEAD`. It is needed if rollback must undo the merge without a force push.

3. **For the coding chat:** push `main` with the connected GitHub push. Plain `git push origin main` is also fine if it works.

Now `main` and the live site will be built from the same code.

## 4. Build from main and deploy

1. **For the coding chat:** build from the merged `main`:

```bash
git switch main
git merge --ff-only origin/main
npm ci
npm run build
grep -aE "^const VERSION" dist/sw.js
```

2. **You:** in the Freebuff app, open Sites, pick NEON DODGE, choose production, and deploy `hosting/manifest.json`. Or paste this in the Freebuff chat: `Deploy the site to production with hosting/manifest.json.`
3. **For the coding chat:** check the live site and the live update file:

```bash
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/
curl -fsS https://neon-dodge-2xp8rz.freebuff.site/sw.js | grep -aE "^const VERSION"
```

The first line must print `HTTP 200`. The `VERSION` line from the live site must match the local `dist/sw.js` line from sub-step 1.

4. **You:** open https://neon-dodge-2xp8rz.freebuff.site in Safari and check that the home screen loads.

## 5. Check the live support page and a real save

1. **For the coding chat:** run:

```bash
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/support.html
curl -fsS https://neon-dodge-2xp8rz.freebuff.site/support.html | grep -F '{{' || echo "No placeholders"
```

Expect `HTTP 200` and `No placeholders`.

2. **You:** open https://neon-dodge-2xp8rz.freebuff.site/support.html in Safari and check that your real email and law show.
3. **You:** open https://neon-dodge-2xp8rz.freebuff.site in Safari. Play one run or change one saved item, such as your pilot name or a setting.
4. **You:** close the tab. Open the live URL again. Confirm that the same progress or value is still there.

## 6. Post the final store screenshots

All 20 images must come from one build: the merged `main` build you deployed in step 4. Do not mix images from an older branch or an older build.

The 10 slots, in order:

1. Home with Play
2. A run
3. Campaign
4. Quick Match
5. Duel lobby
6. Crates picker
7. Crate reveal
8. Collection
9. Odds (the Crate odds screen)
10. Leaderboard

Each slot has two files: `slot-XX-phone.png` (1320 x 2868) and `slot-XX-ipad.png` (2048 x 2732). The App Store build is iPhone only and portrait only, so upload only the 10 phone PNGs for this release. The 10 iPad PNGs stay in the folder for a future iPad build; an iPad portrait lock needs `UIRequiresFullScreen`, which iPadOS 26 ignores, so Apple can reject the build.

The build hash is the `main` commit you built and deployed in step 4. Get it with `git rev-parse HEAD` on `main`. Put the full 40-character hash in `store/screenshots-final/README.md`. Put the first 7 characters in every row of `store/screenshots-final/SHOT-LIST.md`. The later screenshot commit does not change the app build.

1. **For the coding chat:** build `main` and capture all 10 slots at both sizes in one run:

```bash
git switch main
git merge --ff-only origin/main
npm ci
npm run build
npx playwright install chromium
rm -rf store/screenshots-next
node scripts/capture-store-slots.mjs --out store/screenshots-next
```

This writes all 20 PNGs (slots 1 to 10, phone and iPad). The script does not stage or commit them, and it exits non-zero if a shot fails a check. All screens are reached through visible buttons.

2. **For the coding chat:** check that all 20 files exist and that all 20 sizes are right:

```bash
test "$(ls store/screenshots-next/slot-??-phone.png store/screenshots-next/slot-??-ipad.png | wc -l)" -eq 20 && echo "20 FILES PRESENT"
for f in store/screenshots-next/slot-*-phone.png; do file "$f" | grep -q '1320 x 2868' || echo "WRONG SIZE $f"; done
for f in store/screenshots-next/slot-*-ipad.png; do file "$f" | grep -q '2048 x 2732' || echo "WRONG SIZE $f"; done
```

Do not continue until it prints `20 FILES PRESENT` and no `WRONG SIZE` line.

3. **For the coding chat:** copy all 20 files into `store/screenshots-final/` and check the sizes again:

```bash
cp store/screenshots-next/slot-??-phone.png store/screenshots-next/slot-??-ipad.png store/screenshots-final/
for f in store/screenshots-final/slot-*-phone.png; do file "$f" | grep -q '1320 x 2868' || echo "WRONG SIZE $f"; done
for f in store/screenshots-final/slot-*-ipad.png; do file "$f" | grep -q '2048 x 2732' || echo "WRONG SIZE $f"; done
```

4. **For the coding chat:** update the build hash in `README.md` and `SHOT-LIST.md`:

```bash
OLD=$(grep -oE '[0-9a-f]{40}' store/screenshots-final/README.md | head -1)
OLD_SHORT=${OLD:0:7}
HASH=$(git rev-parse HEAD)
SHORT=${HASH:0:7}
sed -i "s/$OLD/$HASH/g; s/$OLD_SHORT/$SHORT/g" store/screenshots-final/README.md store/screenshots-final/SHOT-LIST.md
grep -n "$HASH" store/screenshots-final/README.md
grep -n "$SHORT" store/screenshots-final/SHOT-LIST.md | head -3
```

The first `grep` must show the full hash in `README.md`. The second must show the short hash in `SHOT-LIST.md`.

5. **For the coding chat:** update the byte sizes and SHA-256 values in `docs/store-screenshots-upload-1.0.1.md` to match the new files, then run the screenshot check:

```bash
sha256sum store/screenshots-final/slot-*.png
stat -c '%s %n' store/screenshots-final/slot-*.png
npm run store:shots:check
```

The table must list the new values for every changed image. Keep the existing row order and comma number format. Do not upload until the check prints `STORE SCREENSHOT CHECK PASSED`.

6. **For the coding chat:** commit the 20 images and the updated docs, then push `main` with the connected GitHub push:

```bash
git add store/screenshots-final docs/store-screenshots-upload-1.0.1.md
git status --short store/screenshots-final docs/store-screenshots-upload-1.0.1.md
git commit -m "Update final store screenshots for 1.0.1"
```

Plain `git push origin main` is also fine if it works.

7. **You:** upload the 10 iPhone PNGs (`slot-01-phone.png` to `slot-10-phone.png`) from `store/screenshots-final/` to App Store Connect.

If one image is wrong after upload: replace that one image only, with the same size. Do not replace the other 9. **For the coding chat:** get or make the one replacement from the same `main` build, copy only that file over `store/screenshots-final/<file name>`, check its size (phone 1320 x 2868), commit and push `main` with the connected GitHub push. **You:** upload only that one file.

## 7. Roll back if needed

The previous `main` commit is `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`. To put `main` back on it:

1. **For the coding chat:** run:

```bash
git fetch origin '+refs/heads/*:refs/remotes/origin/*'
git switch main
git reset --hard 9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516
git push --force-with-lease origin main
npm run build
```

If `git push --force-with-lease` fails, do not force push. Undo the release merge with a new commit on `main` instead.

**For the coding chat:** run this, and replace `<merge-commit>` with the hash you wrote down in step 3:

```bash
git switch main
git merge --ff-only origin/main
git revert -m 1 <merge-commit> --no-edit
npm run build
```

Push `main` with the connected GitHub push, or with plain `git push origin main` if it works.

2. **You:** deploy production from `hosting/manifest.json` with the Freebuff Sites tools again. Check that the live URL loads and that the live update file version matches `dist/sw.js`.

## If it goes wrong

- **Red gate:** Do not deploy. If the message names `{{CONTACT_EMAIL}}` or `{{GOVERNING_LAW}}`, fix `legal-tokens.json`, save, and run `npm run release:check` again. For any other red line, stop and send the full output for help.
- **White screen after deploy:** Close the tab and open https://neon-dodge-2xp8rz.freebuff.site again. If it is still white, roll back with step 7 and send a screenshot with the time.
- **Old version still loading:** Close every tab of the game and open the live URL again. If the update line shows, tap it on the home screen. If the live update file version still does not match `dist/sw.js`, roll back with step 7 and send both version lines.
- **Screenshot with the wrong size:** Do not upload it. Replace only that one image with a file of the same size (phone 1320 x 2868), then upload only that file.
- **A score that will not post:** Keep the game open and try once more on a stable connection. If it still fails, take a screenshot with the time, report what you did, and roll back with step 7 if this is on the live site.
- **Lost save:** Do not clear Safari data and do not delete the home-screen app. Do not start a new game. Take a screenshot, report what you did before the save was lost, and roll back with step 7 if this is on the live site.
