# Chinese labels — 1.0.1 fix (1.0.2 branch)

This change fixes the duplicate Chinese names found in the label extraction. Branch `fix/zh-label-consistency`, cut from `release/1.0.1-integration` at `3b688ff`. Only Chinese UI strings changed. English strings, gameplay, numbers and odds are unchanged.

## Chosen labels

| Thing | Chosen Chinese | Old duplicate | File and line changed |
|---|---|---|---|
| Infinite mode | `无限模式` | `无尽模式` | `src/game/strings.ts:1366`, `1367`, `1376`, `1408`, `1464`, `1466`, `1749`, `2454`, `2548`; `index.html:570`, `858` |
| Rematch | `再来一局` | `再战一局` | `src/game/uiStrings.ts:400`; `src/ui/quickMatch.ts:509` |
| Unblock | `取消屏蔽` | `解除屏蔽` | `src/game/uiStrings.ts:155` |
| Blocked list | `已屏蔽昵称` / `没有已屏蔽的昵称。` | `已屏蔽玩家` / `没有已屏蔽的玩家。` | `src/game/uiStrings.ts:151`, `152`, `153`, `233`, `279` |
| Win | `获胜` | `胜利` | `src/game/uiStrings.ts:95`; `src/game/badges.ts:481` |
| Duel mode name | `好友对战` | short `对战` kept for VS and descriptions | `src/game/uiStrings.ts:1290` |
| Campaign stars | `星星` (no change) | — (not the currency) | none |

## Notes

- **Infinite mode**: the menu shows `无限模式`, so `无限模式` is used everywhere. This covers the result and end summary (`vo.runStartInfinite`), stats (`stats.runInfinite`), the offline notice, badges, and `index.html` Chinese text.
- **Rematch**: `再来一局` wins, as `src/i18n.ts` already says. The quick-match rematch button now uses `再来一局` too.
- **Unblock**: the settings button and help text show `取消屏蔽`, so that is the label. The Chinese legal sentence in `public/privacy.html` (`在本地屏蔽或解除屏蔽玩家`) is legal prose, not a button label, so it was left as legal wording.
- **Blocked list**: the settings list and its empty text show `已屏蔽昵称` / `没有已屏蔽的昵称。`, so the static table uses the same words.
- **Win**: the result screens show `获胜` (`duel.win`), so `获胜` is used everywhere, including the `WIN` static pair and the `wins_10` badge name (`获胜 10 场`).
- **Duel**: `好友对战` names the mode (menu card `DUEL A FRIEND`, lobby title `DUEL`, help, and the `Duel` aria name at `src/game/uiStrings.ts:1290`). The short `对战` stays for versus text and descriptions: `VS` → `对战` (`src/game/uiStrings.ts:92`), `对战操作`, `对战代码或链接`, `对战场地`, `对战结果`, `我的对战`, `与机器人对战`, `开始对战` (`duel.start`), `对战需要联网` (`offline.duel`), and badge rules such as `五场对战`. It is a general battle word there, not a second name for the mode.
- **星星 is not the soft currency**: the currency is `火花` everywhere (`SPARKS` → `火花`, `Spark balance` → `火花余额`, and so on). No text calls the currency `星星`. The `星星` text that stays means campaign stars or collectible gold stars: the share card `share.stars` (`src/share/shareStrings.ts:62`, `星星`), the badge group `战役与星星` (`src/game/badges.ts:204`), campaign star strings in `src/game/strings.ts` (`mastery.stars`, `mastery.sr.card`, `practice.noStars`, `chain.noReward`, `wmission.star15`, the `badge.ach_stars_*` / `badge.ach_star*` rules, `set.reset.delete.1`), the skin name `pickleball_servestar` (`发球星星`), and `src/game/uiStrings.ts` pairs `Stars earned` → `已获得星星`, `金色星星`, `星星收藏家`, `星星大师`.

## Tests

- New: `tests/zh-labels.test.mjs`. It fails if any of the old duplicate labels comes back in the Chinese UI sources, if the duel mode name stops being `好友对战` (or the short `对战` leaves the VS line), if a `SPARKS` line says `星星`, or if campaign `星星` is renamed to `火花`.
- Updated tests that asserted the old labels: `tests/zh-strings.test.ts`, `tests/last-20-runs.test.ts`, `tests/endcard-spoken-summary.test.ts`, `tests/browser/last-20-runs.mjs`, `tests/browser/endcard-spoken-summary.mjs`, `tests/browser/voiceover-labels.mjs`.
