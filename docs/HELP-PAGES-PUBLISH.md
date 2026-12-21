# Help pages publish report — 1.0.2

Branch: `qa/help-pages-1.0.2`, based on `origin/feature/release-merge` (`a819350574bfcd0c231b7c7ae78e584c00c69de9`).
Date: 2026-12-21.
Not merged to `main`. Not deployed.

## Important: support chat and index sheet could not be read

The support chat `cloud:1eb11eac-e51d-49d5-94e2-15b89b674d84` was not available in this session. `read_thread_context` returned `Mentioned chat is unavailable` on every attempt. The "Mentioned chat context" block also said `unavailable: true`.

The help index sheet and the two missing page texts (`no sound`, `screen pushed up`) were not in this chat, in the workspace, in attached files, or in reachable git refs. Only the three attached finished texts were available.

Therefore the following could **not** be copied exactly from the sheet and were reconstructed from the attached texts, `docs/BUILD-LABELS-1.0.1.md` on `qa/build-labels` (`4c49d8b`), repo facts and existing help pages:

- the `no sound` and `screen pushed up` page texts (both EN and ZH);
- the titles, home summary lines and home groups of the new pages;
- the neighbour links and the full inbound-link list.

Confirm these against the sheet before publishing. The three attached texts were used as written, with only these changes: `Calm Play` → `Calm play` (matches the real label), the placeholder "check the label in the build" lines in Crates explained replaced with `SHOP` / `商店` and `Crate odds` / `宝箱概率`, section headings added, and the neighbour links named below added.

## Pages

"Six pages" = five new EN/ZH pairs (10 new files) plus the existing crate odds pair, updated in place. There is no duplicate `crate-odds.html`.

### New files (10)

| File (EN and `zh/`) | EN title | ZH title | Home group (EN / ZH) | Home summary (EN / ZH) |
| --- | --- | --- | --- | --- |
| `public/help/no-sound.html` | No sound | 没有声音 | Something is wrong / 遇到问题 | Check the device volume, the Mute row in Settings, and the SOUND: ON / SOUND: OFF button in Pause. / 检查设备音量、设置里的「静音」，以及暂停菜单里的「声音：开」和「声音：关」。 |
| `public/help/screen-pushed-up.html` | Screen pushed up | 屏幕被往上推 | Something is wrong / 遇到问题 | What to do when the keyboard pushes the game screen up. / 键盘把游戏画面往上推时怎么办。 |
| `public/help/leaderboard.html` | How the leaderboard works | 排行榜是怎么运作的 | Leaderboard and names / 排行榜和名字 | How long scores stay, and how reports and blocks work. / 分数保留多久，以及举报和屏蔽怎样运作。 |
| `public/help/whats-new-1-0-1.html` | What's new in 1.0.1 | 1.0.1 新内容 | Start playing / 开始玩 | Crate odds show before you open, and other changes in 1.0.1. / 开宝箱前会显示宝箱概率，以及 1.0.1 的其他变化。 |
| `public/help/crates-explained.html` | What a crate is, and how to see its odds | 宝箱是什么，怎样查看宝箱概率 | SPARKS, crates and skins / 火花、宝箱和皮肤 | What a crate is, what it costs, and how to see its odds before you open it. / 宝箱是什么、价格多少，以及打开前怎样查看宝箱概率。 |

Every new page has the same structure and `<style>` as `starting-page.html`, with EN/ZH language switch links. `{{CONTACT_EMAIL}}` is a literal token in `no-sound.html` and `screen-pushed-up.html` (both languages), as `contact.html` already does. The build replaces it with a link to `../support.html` ("our Support page" / "支持页面").

### Updated existing crate odds pair (2 files)

`public/help/crates-odds.html` and `public/help/zh/crates-odds.html`:

- Added the real path: `SHOP` / `商店`, then `Crate odds` / `宝箱概率`.
- Replaced "Some crates have no Secret skin" with the exact count: 17 of the 41 crates have no Secret skin (verified from `CRATES` and `crateLootOdds(CRATE_LOOT_CATALOGUES[crate])`: 41 crates, 24 with a reachable Secret, 17 without).
- Added the exact panel words `No Secret skin in this crate` / 这个宝箱没有隐藏皮肤 and the 0% Secret row.
- Added a link to `crates-explained.html`.

### Other changed files (20 existing help files + 1 new test)

- `public/help/index.html`, `public/help/zh/index.html`: 5 new entries each with summary lines above; `Calm Play` → `Calm play`.
- `public/help/troubleshooting.html`, `public/help/zh/troubleshooting.html`: links to the new pages; fixed the stale Calm play slower line.
- `public/help/calm-settings.html`, `daily-practice.html`, `faq.html`, `wont-load.html` and their `zh/` pairs: fixed the stale claim that Calm play makes the game slower (EN) / 让游戏变慢 (ZH). Calm play now described as: softer effects, no moving background and a steady field (`src/game/strings.ts:1618`, `:1813`; engine `setCalm` does not change game speed). EN FAQ heading "feels too fast" → "feels too busy"; ZH "太快" → "画面太花"; daily-practice "Slower play" → "Calmer play", ZH "更慢的玩法" → "更平静的玩法". FAQ no longer suggests Calm play for a level that needs more tries.
- `public/help/one-minute.html`, `starting-page.html`, `support-replies.html`, `text-size.html` (EN) and `game-modes.html`, `one-minute.html`, `starting-page.html`, `support-replies.html` (ZH): normalised `Calm Play` → `Calm play` (EN) and `无尽模式` → `无限模式` (ZH) only.
- `tests/help-pages-parity.test.ts`: new help parity test (4 tests).

## Links added

All links below exist in both EN and ZH.

| From | To | Where |
| --- | --- | --- |
| Help home (EN + ZH) | `whats-new-1-0-1.html`, `crates-explained.html`, `leaderboard.html`, `no-sound.html`, `screen-pushed-up.html` | Home list entries with summaries, in the groups shown in the table above |
| `whats-new-1-0-1.html` | `crates-explained.html` | Inline link in "Open a crate to see its odds" |
| `crates-explained.html` | `crates-odds.html` | "For the full odds table and prices..." |
| `crates-odds.html` (EN + ZH) | `crates-explained.html` | Inbound link after the odds table notes |
| `leaderboard.html` | `report-block.html`, `score-not-posted.html` | "To report or block..." (from attached text) and "If a score did not appear..." |
| `troubleshooting.html` (EN + ZH) | `no-sound.html`, `screen-pushed-up.html`, `leaderboard.html` | Sections 6 (sound), 5 (text size / keyboard), score-not-posted section |
| `no-sound.html` | `troubleshooting.html` | Closing "For other problems..." |
| `screen-pushed-up.html` | `text-size.html`, `troubleshooting.html` | Inline text-size link and closing "For other problems..." |

The home entries sit next to their closest existing neighbours: What's new after How to play; Crates explained after Crates and odds; How the leaderboard works between Score not posted and Report and block (the attached leaderboard text says "next to Report and block"); No sound and Screen pushed up after Troubleshooting. These positions, summaries and neighbour links are reconstructed because the sheet could not be read.

## Copy and label checks

Allowed labels only: `SHOP` / 商店, `Crate odds` / 宝箱概率, `Mute` / 静音 (no on/off text; state shown by fill), `SOUND: ON` / `SOUND: OFF` (ZH 声音：开 / 声音：关), `Calm play` / 平静模式 (no visible on/off text), `CAMPAIGN` / 战役.

- No page contains `真实概率` or `无尽模式`.
- No help page contains the stale slower claims (`makes the game slower`, `让游戏变慢`, `会让游戏变慢`, `可以让游戏变慢`).
- No fix promise or restore promise was added.
- ZH campaign pages use `战役` (existing pages); `daily-practice` now uses `无限模式` for the other mode.
- Source facts checked: 41 crates / 410 skins / 17 without Secret (`CRATES`, `CRATE_LOOT_CATALOGUES`, `crateLootOdds`); duplicate SPARKS 5/10/20/40/50; `Mute` label and row description `Silences sound and music. Your volume stays.` (`src/game/strings.ts:1613`–`:1614`); pause button `SOUND: ON` / `SOUND: OFF` (`src/ui/ui.ts:1415`); tapping empty space blurs the name input and closes the keyboard (`src/ui/keyboardInset.ts`). Portrait-only is already stated on `starting-page.html`, `add-to-home-screen.html` and `text-size.html`.

## Gate results

Run in `.qa-worktrees/help-pages-1.0.2`.

| Gate | Command | Result |
| --- | --- | --- |
| Full vitest | `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` | **Pass**, exit 0: 112 test files, 1282 tests passed, including `tests/help-pages-parity.test.ts` (4 tests), `tests/help-page.test.ts` and `tests/help-text-update.test.ts`. This run was before the final neighbour-link copy edits. |
| Help tests after final edits | `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run tests/help-pages-parity.test.ts tests/help-page.test.ts tests/help-text-update.test.ts --maxWorkers=4 --testTimeout=15000` | **Pass**, exit 0: 3 files, 13 tests passed. |
| Build | `npm run build` | **Pass**, exit 0: crate name gates OK, `tsc --noEmit` clean, Vite built; `dist/help` has 26 EN + 26 ZH pages, no raw `{{...}}`, no `Calm Play`, no `无尽模式` or `真实概率`. |
| Release check | `npm run release:check` | **Fail as expected**, exit 1, 6 forbidden string matches only: unfilled `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `dist/privacy.html`, `dist/support.html`, `dist/terms.html`. Fill `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json`. The help pages themselves have no unfilled placeholder. |

## Screenshots and 390x844 check

Headless Chromium (Playwright), viewport 390x844, DPR 2, mobile and touch enabled, `dist` served on `127.0.0.1:4191`. EN and ZH help homes opened; each of the six page links was tapped on the home and the browser landed on the expected URL. Every page: `scrollWidth` 390 = `innerWidth` 390, no `{{`, no banned strings, 0 page errors, 0 console errors. Screenshots are full-page PNGs in `docs/help-pages-1.0.2/`.

| Page | EN | ZH |
| --- | --- | --- |
| Help home | [en-help-home.png](help-pages-1.0.2/en-help-home.png) | [zh-help-home.png](help-pages-1.0.2/zh-help-home.png) |
| No sound | [en-no-sound.png](help-pages-1.0.2/en-no-sound.png) | [zh-no-sound.png](help-pages-1.0.2/zh-no-sound.png) |
| Screen pushed up | [en-screen-pushed-up.png](help-pages-1.0.2/en-screen-pushed-up.png) | [zh-screen-pushed-up.png](help-pages-1.0.2/zh-screen-pushed-up.png) |
| How the leaderboard works | [en-leaderboard.png](help-pages-1.0.2/en-leaderboard.png) | [zh-leaderboard.png](help-pages-1.0.2/zh-leaderboard.png) |
| What's new in 1.0.1 | [en-whats-new-1-0-1.png](help-pages-1.0.2/en-whats-new-1-0-1.png) | [zh-whats-new-1-0-1.png](help-pages-1.0.2/zh-whats-new-1-0-1.png) |
| What a crate is... | [en-crates-explained.png](help-pages-1.0.2/en-crates-explained.png) | [zh-crates-explained.png](help-pages-1.0.2/zh-crates-explained.png) |
| Crates and odds | [en-crates-odds.png](help-pages-1.0.2/en-crates-odds.png) | [zh-crates-odds.png](help-pages-1.0.2/zh-crates-odds.png) |

Reachability from the help home by tap (all true, both languages): `no-sound.html`, `screen-pushed-up.html`, `leaderboard.html`, `whats-new-1-0-1.html`, `crates-explained.html`, `crates-odds.html`.

The screenshots were reviewed at 390 wide. They were not checked on a physical iPhone, and the support chat text was not available to compare against.

## What a phone-only owner must do

- Nothing is needed on the phone to build or publish the branch. The branch is pushed; review the screenshots in this page on the branch if useful.
- After merging and deploying, open the game on the iPhone and check the two reconstructed pages against the real app:
  - No sound: Settings → Sound (`Mute` row, pressed fill, no on/off text), and a run → Pause (`SOUND: ON` / `SOUND: OFF`, 声音：开 / 声音：关).
  - Screen pushed up: tap a name box so the keyboard opens, tap empty space to close it, and check portrait.
- If the exact sheet wording is required, paste the help index sheet and the two page texts (`no sound`, `screen pushed up`) here so the reconstructed copy can be aligned.
- Fill `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json` before release; `release:check` will keep failing until then.
- Merge to `main` and deploy, when approved. Neither was done here.
