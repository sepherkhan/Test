# Store screenshot map — final order

Final 10-slot order. Quick Match (`shot-quickmatch-*`) was re-shot from release head `2b9de7c` (`2b9de7ca4c1192b9365747f7af6d9bf304905c85`); Home (`shot-04-*`) and Leaderboard (`shot-08-*`) were re-shot from `25e6cee`; the other files come from the earlier builds listed below. Sizes: phone = iPhone 6.9-inch, 1320 × 2868; iPad = iPad 13-inch, 2048 × 2732. All images are English only. No files were renamed.

- Re-shot from build `2b9de7c`: `shot-quickmatch-*` (live Quick Match HUD) from a real two-player match (`TESTPILOT` vs `RIVAL01`) on the local worker; no bot opponent. At `2b9de7c` the English station labels read "You", "Opponent", "Computer", "Host", "Room code" and "Quick Match" with no Chinese. Captured at 440 × 956 @3 and 1024 × 1366 @2 with `lang=en`, touch contexts (`isMobile`, `hasTouch`), during the live race (no panel or result card on screen, both scores above 0, no achievement toast or cue).
- Re-shot from build `25e6cee`: `shot-04-*` (Home) and `shot-08-*` (Leaderboard). `25e6cee` changed the Home language button to show only the active code (`EN` in English) and changed the Leaderboard tabs row to four equal columns. Captured at 440 × 956 @3 and 1024 × 1366 @2 with `lang=en`, touch contexts (`isMobile`, `hasTouch`), from a fresh seeded test save (levels empty, all 16 achievements pre-seeded so no achievement toast appears, all 41 crates marked seen; Home also had `nd.st.last = inf` so the Continue button shows, and the install banner was dismissed with Later).
- Re-shot from build `25ca60d`: `shot-01-*` (Gameplay), `shot-campaign-*` (Campaign), `shot-crates-*` (picker), `shot-02-*` (reveal), `shot-odds-*` (REAL ODDS), `shot-10a-phone.png`, `shot-10b-phone.png`, `shot-10-ipad.png` (Settings). Captured at 440 × 956 @3 and 1024 × 1366 @2 with `lang=en`, touch contexts (`isMobile`, `hasTouch`), from a fresh seeded test save (levels 1–6 cleared, all 16 achievements pre-seeded so no achievement toast appears, all 41 crates marked seen).
- Unchanged from build `e07e1c7`: `shot-03-*` (Duel lobby), `shot-05-*` (Daily Hub), `shot-06-*` (Collection), and the extras `shot-07-*`, `shot-09-*`. None of those screens changed between `e07e1c7` and `25ca60d`.
- `shot-08-*` rows were served by the local worker from the same `25e6cee` build (seeded rows `TESTPILOT` 55 and `RIVAL01` 24, mode `infinite`).

## Final order (slot 1 to 10)

| Slot | Shot | Phone file(s) | iPad file(s) |
| --- | --- | --- | --- |
| 1 | Home | `shot-04-phone.png` | `shot-04-ipad.png` |
| 2 | Gameplay | `shot-01-phone.png` | `shot-01-ipad.png` |
| 3 | Campaign | `shot-campaign-phone.png` | `shot-campaign-ipad.png` |
| 4 | Quick Match | `shot-quickmatch-phone.png` | `shot-quickmatch-ipad.png` |
| 5 | Duel a Friend | `shot-03-phone.png` | `shot-03-ipad.png` |
| 6 | Crates | 6a picker `shot-crates-phone.png`<br>6b reveal `shot-02-phone.png`<br>6c REAL ODDS `shot-odds-phone.png` | 6a picker `shot-crates-ipad.png`<br>6b reveal `shot-02-ipad.png`<br>6c REAL ODDS `shot-odds-ipad.png` |
| 7 | Daily Hub | `shot-05-phone.png` | `shot-05-ipad.png` |
| 8 | Leaderboard | `shot-08-phone.png` | `shot-08-ipad.png` |
| 9 | Collection | `shot-06-phone.png` | `shot-06-ipad.png` |
| 10 | Settings | 10a top `shot-10a-phone.png`<br>10b bottom `shot-10b-phone.png` | `shot-10-ipad.png` (middle) |

Slot 6 holds the crate picker, one crate reveal and the REAL ODDS sheet together. Slot 10 needs two phone frames because one phone frame cannot hold the whole Settings list.

## File detail

| File | Pixel size | Slot | What the image really shows |
| --- | --- | --- | --- |
| `shot-04-phone.png` | 1320 × 2868 | 1 Home | Home menu: language button reads "EN" (active code only, one line), sound button, logo, BEST 39 and SPARKS 5,000, Play, Continue INFINITE, campaign progress 0% (0/100 levels · 0/300 ★, NEXT: LEVEL 1), "Crate open ready", four mode cards (Infinite, Campaign, Quick Match, Duel a Friend) and menu tiles (Daily, Season, Levels, Shop, Collection, Badges 1/116, Leaderboard, Achievements, Settings), "Start a streak today." No install banner and no achievement toast. |
| `shot-04-ipad.png` | 2048 × 2732 | 1 Home | Home menu: language button reads "EN" (active code only, one line), sound button, logo, BEST 39 and SPARKS 5,000, Play, Continue INFINITE, campaign progress 0% (0/100 levels · 0/300 ★, NEXT: LEVEL 1), "Crate open ready", four mode cards (Infinite, Campaign, Quick Match, Duel a Friend) and menu tiles (Daily, Season, Levels, Shop, Collection, Badges 1/116, Leaderboard, Achievements, Settings), "Start a streak today." No install banner and no achievement toast. |
| `shot-01-phone.png` | 1320 × 2868 | 2 Gameplay | Campaign Level 1 "First Light" live play at 29 s: SCORE 200, BEST 200 with NEW BEST!, timer 29 s, level label "LEVEL 1 · FIRST LIGHT", orb, star, hazard and both touch pads. The non-campaign level chip is hidden and no toast or achievement popup is on screen. |
| `shot-01-ipad.png` | 2048 × 2732 | 2 Gameplay | Campaign Level 1 "First Light" live play at 29 s: SCORE 200, BEST 200 with NEW BEST!, timer 29 s, level label "LEVEL 1 · FIRST LIGHT", orb, star, hazard and both touch pads. The non-campaign level chip is hidden and no toast or achievement popup is on screen. |
| `shot-campaign-phone.png` | 1320 × 2868 | 3 Campaign | Campaign level select: CAMPAIGN / LEVELS, "6/100 CLEARED · 16/300 ★ · 5%", Level mastery (6 of 100 cleared, 16 of 300 stars, 4 mastered). First Light chapter (Levels 1–10): levels 01–06 cleared with stars and best scores (3, 3, 2, 3, 3, 2 stars; bests 12,400 to 21,900), 07 Laser Line next (Best 0), 08–10 locked. Levels 11–20 header with 11–13, and the top of the 14–16 row at the scroll edge. |
| `shot-campaign-ipad.png` | 2048 × 2732 | 3 Campaign | Campaign level select: CAMPAIGN / LEVELS, "6/100 CLEARED · 16/300 ★ · 5%", Level mastery (6 of 100 cleared, 16 of 300 stars, 4 mastered). First Light chapter (Levels 1–10): levels 01–06 cleared with stars and best scores, 07 Laser Line next, 08–10 locked; Levels 11–20 and 21–30 and the start of Levels 31–40 visible below. |
| `shot-quickmatch-phone.png` | 1320 × 2868 | 4 Quick Match | Live Quick Match HUD during a real two-player match: "QUICK MATCH", "You 53", timer 4:55, "Opponent 50" with the two score bars, and the live playfield with the ship and two red hazards. No ready/search/waiting panel and no result card. |
| `shot-quickmatch-ipad.png` | 2048 × 2732 | 4 Quick Match | Live Quick Match HUD during a real two-player match: "QUICK MATCH", "You 62", timer 4:54, "Opponent 51" with the two score bars, and the live playfield with the ship and a red hazard. No ready/search/waiting panel and no result card. |
| `shot-03-phone.png` | 1320 × 2868 | 5 Duel a Friend | Duel a Friend lobby: room code, host, waiting for a player, computer player option and Start disabled. |
| `shot-03-ipad.png` | 2048 × 2732 | 5 Duel a Friend | Duel a Friend lobby: room code, host, waiting for a player, computer player option and Start disabled. |
| `shot-crates-phone.png` | 1320 × 2868 | 6a Crates picker | Crate picker: SHOP, SPARKS 5,020, SHARE CARD, filters All (selected) / Owned / Not owned / New. NEW THIS WAVE (Volcano, Arcade, Desert, Knight, Jungle, Clock Tower, Dream, Puzzle, Night Market, Fireworks) and LIVE CRATES (Spaceship, Animal, Alien, Car, Christmas, Sports, with the tops of Food, Music, Fantasy at the scroll bottom). 0/10 or 1/10 owned, price 50, no NEW badges. |
| `shot-crates-ipad.png` | 2048 × 2732 | 6a Crates picker | Crate picker scrolled to the end: SHOP, SPARKS 5,020, filters, last NEW THIS WAVE row (Clock Tower, Dream, Puzzle, Night Market, Fireworks), then LIVE CRATES from Spaceship to Spellbook (all 31 live crates), 0/10 or 1/10 owned, price 50, no NEW badges, bottom padding visible. |
| `shot-02-phone.png` | 1320 × 2868 | 6b Crate reveal | Crate reveal after one open: UNCOMMON · VOLCANO CRATE / Black Glass, NEW SKIN, "So close!", SPARKS 4,970, buttons OPEN AGAIN · 50, OPEN 10 · 500, COLLECTION, Done. The "Crate opened" cue sits at the top-left, clear of the buttons. |
| `shot-02-ipad.png` | 2048 × 2732 | 6b Crate reveal | Crate reveal after one open: COMMON · VOLCANO CRATE / Steam Vent, NEW SKIN, "So close!", SPARKS 4,970, buttons OPEN AGAIN · 50, OPEN 10 · 500, COLLECTION, Done. The "Crate opened" cue sits at the top-left, clear of the buttons. |
| `shot-odds-phone.png` | 1320 × 2868 | 6c REAL ODDS | REAL ODDS panel during a 1x Volcano crate opening: "OPENING ONE VOLCANO WHEEL…" with the wheel and Skip, hub label STEAM VENT, the "Crate opened" cue at the top-left (no longer over the bottom of the screen). One column of five rows — Common 49.9% / 1 in 2.004 / DUPLICATE +5, Uncommon 30% / 1 in 3.333 / DUPLICATE +10, Rare 15% / 1 in 6.667 / DUPLICATE +20, Epic 5% / 1 in 20 / DUPLICATE +40, Secret 0.1% / 1 in 1,000 / DUPLICATE +50 — plus the duplicate refunds line and the fixed-odds note. |
| `shot-odds-ipad.png` | 2048 × 2732 | 6c REAL ODDS | REAL ODDS panel during a 1x Volcano crate opening: "OPENING ONE VOLCANO WHEEL…" with the wheel and Skip, hub label ROCK HEAP, the "Crate opened" cue at the top-left. One column of five rows — Common 49.9% / 1 in 2.004 / DUPLICATE +5, Uncommon 30% / 1 in 3.333 / DUPLICATE +10, Rare 15% / 1 in 6.667 / DUPLICATE +20, Epic 5% / 1 in 20 / DUPLICATE +40, Secret 0.1% / 1 in 1,000 / DUPLICATE +50 — plus the duplicate refunds line and the fixed-odds note. |
| `shot-05-phone.png` | 1320 × 2868 | 7 Daily Hub | Daily Hub: Daily Challenge, daily SPARKS, 7-day track, weekly goals and free box. |
| `shot-05-ipad.png` | 2048 × 2732 | 7 Daily Hub | Daily Hub: Daily Challenge, daily SPARKS, 7-day track, weekly goals and free box. |
| `shot-08-phone.png` | 1320 × 2868 | 8 Leaderboard | Leaderboard (THIS WEEK): TESTPILOT rank 1 with 55 (YOU), RIVAL01 rank 2 with 24, second-row three-dot menu visible and closed. Tabs on one row: THIS WEEK (selected) / TODAY / ALL TIME / Steady field. On phone the tab labels "THIS WEEK" and "Steady field" wrap onto two lines with no clipping. Footer inside the card: "YOUR BEST · RANK 1 · 55 PTS · TESTPILOT", "PLAYING AS TESTPILOT" and "Your name and score show on the public leaderboard." The hidden-name and rival note lines are not shown. |
| `shot-08-ipad.png` | 2048 × 2732 | 8 Leaderboard | Leaderboard (THIS WEEK): TESTPILOT rank 1 with 55 (YOU), RIVAL01 rank 2 with 24, second-row three-dot menu visible and closed. Tabs on one row: THIS WEEK (selected) / TODAY / ALL TIME / Steady field. Footer inside the card: "YOUR BEST · RANK 1 · 55 PTS · TESTPILOT", "PLAYING AS TESTPILOT" and "Your name and score show on the public leaderboard." The hidden-name and rival note lines are not shown. |
| `shot-06-phone.png` | 1320 × 2868 | 9 Collection | Collection: Volcano crate, Common filter, 3 of 410 collected, 407 skins left, owned and locked skins. |
| `shot-06-ipad.png` | 2048 × 2732 | 9 Collection | Collection: Volcano crate, Common filter, 3 of 410 collected, 407 skins left, owned and locked skins. |
| `shot-10a-phone.png` | 1320 × 2868 | 10a Settings (upper) | Settings, upper part, starting at the Text size row ("Display" heading is above the frame): Text size with Small / Medium (selected) / Large on one row and "Medium" on a single line, "Sample text: clear and easy to read.", Higher contrast (Off), Low-end mode (Off), Appearance (Background: Deep Night), Language (English), Sound (Sound effects 70, Music 70, Mute with "Silences sound and music. Your volume stays." fully visible). |
| `shot-10b-phone.png` | 1320 × 2868 | 10b Settings (lower) | Settings, lower part: Names and leaderboard (Change name TESTPILOT, Blocked names 0), Backup (Export backup code, Import backup code, browser save note), Legal (Terms of Use, Privacy Policy, Support, Help), About (Stats, Version 1.0.0 (1)). |
| `shot-10-ipad.png` | 2048 × 2732 | 10 Settings (middle) | Settings, middle part: Drag sensitivity (Slow / Normal / Fast), Calm play (Calm play, Softer effects, No moving background, Steady field, One-thumb layout, Quiet Daily Hub, Daily Challenge reminder), Names and leaderboard, Backup, Legal (Terms of Use, Privacy Policy, Support, Help). Top Display/Appearance/Language/Sound and lower About/Danger zone are outside the frame. |

## Checks on the re-shot files

- Pixel sizes confirmed from the PNG headers: phone 1320 × 2868 (440 × 956 @3); iPad 2048 × 2732 (1024 × 1366 @2).
- Quick Match (build `2b9de7c`): the live HUD reads "QUICK MATCH", "You 53" / "Opponent 50" on phone and "You 62" / "Opponent 51" on iPad with the timer at 4:55 / 4:54; both scores are above 0; the "Computer" label is absent; no ready/search/waiting panel, countdown or result card is visible; no Chinese/CJK characters in any visible text; `lang=en`; no cut text or horizontal overflow.
- Home (build `25e6cee`): the `#btn-lang` language button shows exactly "EN" on one line at the top-left, and its text has no CJK; no achievement toast and no install banner; `lang=en`; no cut text or horizontal overflow.
- Leaderboard (build `25e6cee`): the four tabs (THIS WEEK selected, TODAY, ALL TIME, Steady field) sit on one row with no overlap; the footer stays inside the card (phone footer bottom 780 px vs card bottom 797 px; iPad 960 px vs 981 px).
- No cut or clipped text at the viewport or scroll edges (every visible text line checked against the viewport and all clipping ancestors; Settings checked line by line inside `#set-body`); no overlapping text in crate tiles, odds rows/cells or the reveal card.
- No Chinese/CJK characters in any visible text; HTML `lang` is `en`.
- No horizontal scrollbar or horizontal overflow: document, body, `#levels-scroll`, `#shop-grid-scroll` and `#shop-grid` have equal client and scroll widths (440 / 1024).
- Gameplay: touch controls shown (`.has-touch`), level chip hidden in campaign, no achievement toast or cue on screen at the 29 s frame (all 16 achievements were pre-seeded).
- Reveal: single NEW SKIN, no duplicate row, "So close!" near-miss text, and the "Crate opened" cue sits at the top-left with no button overlap.
- REAL ODDS: the five rows match the exact expected values and 1-in figures; every cell stays inside the panel and no cells overlap; the "Crate opened" cue sits at the top-left, clear of the Skip button.
- Leaderboard: rows come from the local worker (`TESTPILOT` 55 with YOU, `RIVAL01` 24); loading, offline, hidden-name and rival note lines are hidden.
- Small-phone probe (not a store size): at 343 × 640 the leaderboard footer stays inside the card and viewport (footer bottom 534 px vs card bottom 547 px, viewport height 640 px) with the `25e6cee` short-phone rule. The earlier `25ca60d` clip (footer bottom about 695 px vs card bottom 624 px) is gone. Both store sizes are clean.
- No red banners or error states on screen.

## Extras (not in the final 10)

- `shot-07-phone.png`, `shot-07-ipad.png` — Season Track: Season 1 First Light, starts 2027-01-05, "Season has not started yet", locked tiers and missions. **Extra:** no Season slot in the final order, and the season is not live yet (starts 2027-01-05), so the screen only shows a not-started state.
- `shot-09-phone.png`, `shot-09-ipad.png` — Old Volcano crate sheet with ODDS summary: Common 49.9%, Uncommon 30%, Rare 15%, Epic 5%, Secret 0.1%; no 1-in lines. **Extra:** old odds sheet, superseded by `shot-odds-phone.png` / `shot-odds-ipad.png` (REAL ODDS), which shows the fixed 1-in odds and duplicate refunds during an opening.

## Complete set and gaps

- All 10 slots are present in English for both sizes (phone 1320 × 2868 and iPad 2048 × 2732). No slot is waiting on a fix.
- Slot 4 Quick Match now shows the live Quick Match HUD, shot from `2b9de7c`; the old `fd91e8f` result-card image is replaced.
- All other image files were checked for Chinese text and for the old two-code Home language button. None shows Chinese text. The Home language button reads "EN" only. No other slot needed a re-shoot.
- File-count notes: on the original map, **slot 10 Settings** on phone is split across `shot-10a-phone.png` and `shot-10b-phone.png`, and `shot-10-ipad.png` shows only the middle section of the list. **Slot 6** carries three files per size (picker, reveal, REAL ODDS).
