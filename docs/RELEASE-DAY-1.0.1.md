# Release Day 1.0.1 — Owner Steps (iPhone)

This page is for the owner. Run the commands in the Freebuff terminal on your iPhone. Only you can merge to `main`.

## Two more fixes in 1.0.1

- **Leaderboard names:** hidden names no longer show in the remote list. If a list refresh fails, the last good list stays on screen instead of an empty list.
- **Game update:** the update line and reload wait for a safe point. An update does not cut off a run, the save-name choice, or a score upload. If an old cached file fails to load, the game reloads once and shows a clear screen with a button instead of a white screen.

## 1. Fill the two legal values

1. Start on the release branch:

```bash
git fetch origin
git switch feature/release-merge
git pull --ff-only origin feature/release-merge
```

2. Open `legal-tokens.json` in the Freebuff editor.
3. Put your real support email in `CONTACT_EMAIL`.
4. Put the law that governs the game in `GOVERNING_LAW`.
5. Keep the quotes and the comma. Example shape:

```json
{
  "CONTACT_EMAIL": "your real email",
  "GOVERNING_LAW": "your law"
}
```

6. Save the file. Run this command:

```bash
npm run release:check
```

7. Check the last line starts with `RELEASE STRING CHECK PASSED`. It must say `no ... unfilled placeholders`. If it still lists `{{CONTACT_EMAIL}}` or `{{GOVERNING_LAW}}`, save the file and run the command again.
8. Commit and push the two values so the merge keeps them:

```bash
git add legal-tokens.json
git commit -m "Fill legal tokens for 1.0.1"
git push origin feature/release-merge
```

## 2. Build and deploy the site

1. Build the site release:

```bash
npm run build
```

2. Deploy the site to production from `hosting/manifest.json`. In the Freebuff app, open Sites, pick NEON DODGE, choose production, and deploy `hosting/manifest.json`. Or send this in the Freebuff chat: `Deploy the site to production with hosting/manifest.json.`
3. Check the live URL loads:

```bash
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/
```

4. It must print `HTTP 200`. Open https://neon-dodge-2xp8rz.freebuff.site in Safari and check the home screen loads.

## 3. Merge the release branch into main

Only you can do this step. Do not ask anyone else to merge to `main`.

```bash
git fetch origin
git switch main
git pull --ff-only origin main
git merge --no-ff origin/feature/release-merge -m "Release 1.0.1"
git push origin main
```

Before this merge, `main` is at `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`.

## 4. Capture the final store screenshots

1. Build the merged release and capture slots 6, 8, 9 and 10 into `store/screenshots-final/`:

```bash
git switch main
npm run build
npx playwright install chromium
node scripts/capture-store-slots.mjs --out store/screenshots-final
```

2. Check the sizes of all 8 new PNGs:

```bash
file store/screenshots-final/slot-06-phone.png store/screenshots-final/slot-06-ipad.png store/screenshots-final/slot-08-phone.png store/screenshots-final/slot-08-ipad.png store/screenshots-final/slot-09-phone.png store/screenshots-final/slot-09-ipad.png store/screenshots-final/slot-10-phone.png store/screenshots-final/slot-10-ipad.png
```

3. Phone files must say `1320 x 2868`. iPad files must say `2048 x 2732`. The script also stops if any size is wrong.

## 5. Check the live support page and a real save

1. Check the live support page returns HTTP 200 and has no placeholders:

```bash
curl -fsS -o /dev/null -w "HTTP %{http_code}\n" https://neon-dodge-2xp8rz.freebuff.site/support.html
curl -fsS https://neon-dodge-2xp8rz.freebuff.site/support.html | grep -F '{{' || echo "No placeholders"
```

2. Expect `HTTP 200` and `No placeholders`. Open https://neon-dodge-2xp8rz.freebuff.site/support.html in Safari and check your real email and law show.
3. In Safari, open https://neon-dodge-2xp8rz.freebuff.site. Play one run or change one saved item, such as your pilot name or a setting.
4. Close the tab. Open the live URL again. Confirm the same progress or value is still there.

## 6. Roll back if needed

The previous main commit is `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516`. To put `main` back on it:

```bash
git fetch origin
git switch main
git reset --hard 9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516
git push --force-with-lease origin main
npm run build
```

Then deploy production from `hosting/manifest.json` with the Freebuff Sites tools again. Check the live URL loads.

## If it goes wrong

- **Red gate:** Do not deploy. If the message names `{{CONTACT_EMAIL}}` or `{{GOVERNING_LAW}}`, fix `legal-tokens.json`, save, and run `npm run release:check` again. For any other red line, stop and send the full output for help.
- **Wrong screenshot size:** Delete the bad PNG. Run `npm run build`, then run the capture command in step 4 again. Do not upload a bad file.
- **Blank screen after deploy:** Close the tab and open https://neon-dodge-2xp8rz.freebuff.site again. If it is still blank, roll back with step 6 and send a screenshot with the time.
- **Lost save:** Do not clear Safari data and do not delete the home-screen app. Do not start a new game. Take a screenshot, report what you did before the save was lost, and roll back with step 6 if this is on the live site.
