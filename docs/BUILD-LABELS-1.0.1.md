# Build labels 1.0.1 — exact on-screen strings

Audit of the built app on `origin/feature/release-merge` (`a819350574bfcd0c231b7c7ae78e584c00c69de9`), branch `qa/build-labels`.
Built with `npm run build`; `dist` served locally and driven with Playwright (headless Chromium) at 390x844, DPR 2.
English run first; then the in-game language switch: Settings → Language (`#set-lang-btn`) → `简体中文` (`#set-lang-zh`). `<html lang>` became `zh-CN` and `nd.lang` became `zh`.
Test save: returning player, 5,020 SPARKS, level 1; `/api/**` mocked with an empty OK response. Page errors and console errors: 0.
No app source files changed.

| Purpose | EN string | ZH string | File where it is defined | Screenshot path |
| --- | --- | --- | --- | --- |
| 1. Button that opens the crate shop (home screen bottom bar, `#btn-shop`) | `SHOP` | `商店` | `index.html:517` (markup); `src/game/uiStrings.ts:41` (EN→ZH pair) | `docs/build-labels/1-crate-shop-button-en.png`, `docs/build-labels/1-crate-shop-button-zh.png` |
| 2a. Button that opens crate odds (crate shop screen, `#btn-loot-odds-picker`; the crate-sheet button `#btn-loot-odds-sheet` has the same text) | `Crate odds` | `宝箱概率` | `index.html:2677` (`#btn-loot-odds-picker`) and `index.html:2675` (`#btn-loot-odds-sheet`); `src/game/uiStrings.ts:125` (also `:1120`, `:1218`) | `docs/build-labels/2a-crate-odds-button-en.png`, `docs/build-labels/2a-crate-odds-button-zh.png` |
| 2b. Crate odds sheet title (`#loot-odds-title`; inline panel heading `.shop-odds__title` in the crate sheet has the same text) | `Crate odds` | `宝箱概率` | `index.html:2744` (`#loot-odds-title`), `index.html:2649` (`.shop-odds__title`); `src/game/uiStrings.ts:125` | `docs/build-labels/2b-crate-odds-sheet-en.png`, `docs/build-labels/2b-crate-odds-sheet-zh.png` |
| 3. Settings row that turns sound on and off (Settings → Sound → `#set-mute`) | Label `Mute`; button `Mute`. No visible on/off text (see note 3). | Label `静音`; button `静音`. No visible on/off text (see note 3). | `index.html:1389` (`#set-mute-label`), `index.html:1393` (`#set-mute`); `src/game/strings.ts:1613` / `:1808` (`set.mute`); state: `src/ui/settings.ts:564`, `:1216`; pressed fill: `src/settings.css:727` | `docs/build-labels/3-settings-sound-row-en.png`, `docs/build-labels/3-settings-sound-row-zh.png` |
| 4. Calm Play row in Settings (`#set-calm-play`, group `#set-g-calm`) | Label `Calm play`; no visible on/off text. Switch accessible name: `Calm Play, off` → `Calm Play, on`. | Label `平静模式`; no visible on/off text. Switch accessible name: `平静模式，关` → `平静模式，开`. | `index.html:1442`, `:1447`, `:1452`; `src/game/strings.ts:1617` / `:1812` (`calm.play`), `:2463`–`:2464` / `:2514`–`:2515` (`vo.calmOn`, `vo.calmOff`); `src/ui/settings.ts:1014`–`:1020` (`renderToggleLabels`) | `docs/build-labels/4-settings-calm-play-row-en.png`, `docs/build-labels/4-settings-calm-play-row-zh.png` |
| 5. Campaign entry on the home screen (`#btn-campaign`) | Title `CAMPAIGN`; card reads `MODE 02` / `CAMPAIGN` / `100 levels. New hazards as you go.` / `LEVEL 1 · FIRST LIGHT` | Title `战役`; card reads `模式 02` / `战役` / `100 个关卡，一路解锁新障碍。` / `关卡 1 · 霓虹初光` | `index.html:467`–`472`; `src/game/uiStrings.ts:21` (`CAMPAIGN`/`战役`), `:27`, `:28`, `:34` | `docs/build-labels/5-campaign-entry-en.png`, `docs/build-labels/5-campaign-entry-zh.png` |

## Notes

1. **Crate shop.** Tapping `#btn-shop` on the home screen opens `#screen-loot` directly (`app.dataset.state` = `loot`); `#screen-shop` did not open. The crate shop screen title `#loot-title` is also `SHOP` / `商店`. `#btn-shop` has no `aria-label`; its text is the only name.

2. **Crate odds.** Both `#btn-loot-odds-picker` (crate shop screen) and `#btn-loot-odds-sheet` (crate sheet) open the same `#loot-view-odds` view. Button text and `aria-label` are `Crate odds` / `宝箱概率`. The view title `#loot-odds-title` and its `aria-label` are `Crate odds` / `宝箱概率`.
   The crate sheet's own title `#shop-sheet-title` is the selected crate name (variable, not the odds title). Rendered for the test crate: `VOLCANO` / `火山宝箱` (default name `src/game/cratesWave6Data.ts:42`; EN and ZH name maps `src/game/stringsWave6.ts:229`–`243`).
   The odds view subtitle `#loot-odds-crate` is also variable: rendered `VOLCANO CRATE · LIVE ODDS` / `火山宝箱 · 实时概率` (`src/ui/loot.ts:1249`; translation `src/i18n.ts:291`).
   The crate shop title `#loot-title` is `SHOP` / `商店`; the crate shop's "Crate odds" button sits at the bottom of the first view, at y 792–836 in the 390x844 viewport.

3. **Sound row.** The group heading is `Sound` / `声音` (`src/game/strings.ts:1558` / `:1753`). The only row that turns sound on and off is the `Mute` row. Its label and button text stay `Mute` / `静音` in both states — there is no visible on/off text on the row. State is shown by the pressed button fill and exposed as `aria-pressed="false"` (sound on) → `aria-pressed="true"` (muted). Row description: `Silences sound and music. Your volume stays.` / `关闭声音和音乐，保留音量设置。` (`src/game/strings.ts:1614` / `:1809`).
   The only visible sound on/off text in the built app is the Pause menu button `#btn-sound-pause`: `SOUND: ON` / `SOUND: OFF` (EN), `声音：开` / `声音：关` (ZH). Defined in `src/game/uiStrings.ts:1278`–`1279`, set in `src/ui/ui.ts:1408`–`1416`; verified in the built app in both languages. The home and HUD sound buttons are icon-only with `aria-label` and `title` `Sound` / `声音` and `aria-pressed` true/false (`index.html:331`, `index.html:198`).

4. **Calm Play row.** The group heading and the row label are both `Calm play` / `平静模式`. The row has no visible on/off text; the control is a switch (checkbox). Its accessible name is `Calm Play, off` → `Calm Play, on` (EN, capital P in `Play`) and `平静模式，关` → `平静模式，开` (ZH). Row description: `Turns on softer effects, no moving background and steady field.` / `开启柔和特效、无动态背景和稳定场地。` (`src/game/strings.ts:1618` / `:1813`).

5. **Campaign entry.** The Chinese word on the home campaign card is `战役` (card title). The English title is `CAMPAIGN`. The home campaign progress strip reads `CAMPAIGN 0%` / `战役 0%` (`#menu-campaign-pct`) and `NEXT: LEVEL 1` / `下一关：关卡 1` (`#menu-next-chip`), with `0/100 LEVELS · 0/300 ★` / `0/100 关卡 · 0/300 ★` (`#menu-campaign-label`). The level sub `#menu-campaign-sub` is variable; with the level 1 test save it rendered `LEVEL 1 · FIRST LIGHT` / `关卡 1 · 霓虹初光` (`index.html:447`–`448`, `:456`, `:467`–`472`; `src/game/uiStrings.ts:21`–`22`, `:27`–`28`, `:34`).

## Reachability

- All five items were reached in the built app at 390x844 in both English and Chinese.
- Not checked: languages other than English and Chinese, real network/leaderboard data, and any device other than the headless 390x844 viewport.
