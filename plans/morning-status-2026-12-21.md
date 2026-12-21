# Morning Status — 2026-12-21

Checked 2026-12-21 05:20 UTC (2026-12-20 21:20 PT).

## What is live now

- Main: `9b2e0b7ba88a8e91a05d6a201ce2e3e0dae39516` (`9b2e0b7`). It did not change.
- Live site: https://neon-dodge-2xp8rz.freebuff.site
- Release branch: `feature/release-merge` at `6bc7b1b`.
- Since 2026-12-20 20:00 PT: nothing changed. No branch head moved. Main and release-merge are the same.

## The one blocker

`legal-tokens.json` is still empty. `npm run release:check` fails on 6 placeholders. They are `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in the privacy, support and terms pages in `dist`. Fill the file to unblock the release.

## Do these on your phone, in order

1. Open `legal-tokens.json` in the Freebuff editor. Put your real support email in `CONTACT_EMAIL`. Put the law that governs the game in `GOVERNING_LAW`. Keep the quotes and the comma. Save the file.
2. Post this in the Freebuff chat: `Commit and push legal-tokens.json on feature/release-merge, then rerun npm run release:check and tell me the result.` Wait for a pass.
3. Post this in the Freebuff chat: `Merge feature/release-merge into main now. I approve this merge.` Wait for the coding chat to confirm the push.
4. In Freebuff Sites, open your site's production settings. Check the Worker has a D1 binding named `DB` and a cron trigger `*/10 * * * *`.
5. Deploy production from `hosting/manifest.json`. Or post: `Deploy the site to production with hosting/manifest.json.`
6. In Safari, open https://neon-dodge-2xp8rz.freebuff.site/ and check the home screen loads. Open https://neon-dodge-2xp8rz.freebuff.site/support.html and check your real email and law show. Play one run or change a setting. Close the tab. Open the site again. Check the value stayed.

## New red or broken

- None. The gate on `6bc7b1b` is all green. It passed build, typecheck, 409 unit tests, 1275 vitest tests, 20 store shots, 28 audit checks, 51 boot guard checks and 60 of 60 browser scripts.
- The only red item is `release:check` with the same 6 placeholders. It is not new.

## Waiting on a real iPhone or iPad

- Safari: safe areas, address bar height, sound after a call or silent switch, touch, Chinese text wrap, home screen web app.
- Installed home screen app: offline start, update prompt, missing-file screen, recovery after network loss.
- An old cached file after a new deploy, on iOS Safari below 27.3.
- A save that stays after relaunch, and backup recovery after a bad save.
- Real Reduce Motion timing.
- App shell on a device: portrait lock, status bar, haptics, sound, legal links.
