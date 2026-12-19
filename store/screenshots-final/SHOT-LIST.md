# Store screenshot map — final order

One clean 10-slot set re-shot from a single build: release head `4b39eed2408400657fad40923bdcabb95024392c` (`feature/release-merge`, the small-phone leaderboard fix merged on top of `2b9de7c`). All 20 files come from that head. Nothing here comes from the older heads (`e07e1c7`, `25ca60d`, `25e6cee`, `2b9de7c`).

- Sizes: **phone** = iPhone 6.9-inch, 1320 × 2868 (440 × 956 @3); **iPad** = iPad 13-inch, 2048 × 2732 (1024 × 1366 @2).
- Every shot uses a fresh seeded test save (levels 1–6 cleared, all 16 achievements pre-seeded so no achievement toast fires, all 41 crates marked seen; Home/Gameplay use an empty campaign save and Home also has `nd.st.last = inf` so Continue INFINITE shows, with the install banner dismissed).
- Contexts: `lang=en`, `isMobile`, `hasTouch`, `locale=en-US`, `colorScheme=dark`. All images are English only; no Chinese/CJK anywhere; no dev panel, debug overlay, toast or cut text.
- Slots 1–8 and 10 were captured from the built `dist` of `4b39eed` served at `http://127.0.0.1:4305/` with `/api/` routed to a local worker running the same `4b39eed` code (seeded rows `TESTPILOT` 55 and `RIVAL01` 24, mode `infinite`).
- Slot 9 was captured from the Vite dev server of the same `4b39eed` source (`http://127.0.0.1:4308/?debug`). At `4b39eed` the full pre-open REAL ODDS view (`#loot-view-odds`) has no visible entry point: the ODDS button was removed in `13bab7e`, and the crate sheet only shows compact percentages. The view was opened before any open with `window.__neonDodge.lootUI.showOddsPanel()`; the `?debug` panel stayed hidden and the open/spin/reveal views were never shown. See "Still needs RIGBY".
- Slot 5 shows the Duel lobby entry state (Create room / Join with code / Power-ups) because the waiting-room card is 1029 px tall at 440 × 956 and cannot fit the phone viewport at any scroll position. See "Still needs RIGBY".

## Final 10-slot map

| Slot | Screen | Phone file | iPad file | Head | Size | Check |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Home / Play | `slot-01-phone.png` | `slot-01-ipad.png` | `4b39eed` | phone 1320 × 2868 · iPad 2048 × 2732 | Language button reads exactly "EN" on one line; Play and Continue INFINITE visible; BEST 39; no install banner; no toast; no CJK; no cut text or overflow. |
| 2 | Run (Campaign Level 1 live play) | `slot-02-phone.png` | `slot-02-ipad.png` | `4b39eed` | phone 1320 × 2868 · iPad 2048 × 2732 | Live play at 29 s: SCORE 200, BEST 200 / NEW BEST!, "LEVEL 1 · FIRST LIGHT", both touch pads, level chip hidden; no toast or cue; no CJK; no cut text. |
| 3 | Campaign | `slot-03-phone.png` | `slot-03-ipad.png` | `4b39eed` | phone 1320 × 2868 · iPad 2048 × 2732 | CAMPAIGN / LEVELS, "6/100 CLEARED · 16/300 ★ · 5%", Level mastery, First Light 01–06 cleared, 07 next, 08–10 locked; one scroll axis; no toast; no cut text. |
| 4 | Quick Match | `slot-04-phone.png` | `slot-04-ipad.png` | `4b39eed` | phone 1320 × 2868 · iPad 2048 × 2732 | Real two-player match on the local worker (`TESTPILOT` vs `RIVAL01`, touch contexts); live HUD "QUICK MATCH" with You 46 / 4:56 / Opponent 25 on phone and You 41 / 4:56 / Opponent 26 on iPad; no panel, countdown or result; no "Computer"; no CJK. |
| 5 | Duel lobby | `slot-05-phone.png` | `slot-05-ipad.png` | `4b39eed` | phone 1320 × 2868 · iPad 2048 × 2732 | Duel lobby entry state: DUEL, Create room, Room code (Enter 4-character code), Join with code, Power-ups legend (Shield, Blink, Slow Time, Surge); card fits inside viewport on both sizes; waiting panel hidden; no toast; no CJK. |
| 6 | Crates picker | `slot-06-phone.png` | `slot-06-ipad.png` | `4b39eed` | phone 1320 × 2868 · iPad 2048 × 2732 | SHOP picker, SPARKS 5,020, filter All, 41 tiles, no NEW pills, no overlapping names, 0 horizontal overflow; iPad is scrolled to the last row (same position as the earlier approved picker); no toast. |
| 7 | Crate reveal | `slot-07-phone.png` | `slot-07-ipad.png` | `4b39eed` | phone 1320 × 2868 · iPad 2048 × 2732 | One open: "Crate opened" cue top-left, EPIC · VOLCANO CRATE / Magma Titan / NEW SKIN / "So close!", SPARKS 4,970, OPEN AGAIN · 50, OPEN 10 · 500, COLLECTION, Done; no overlap; no toast; no CJK. |
| 8 | Collection | `slot-08-phone.png` | `slot-08-ipad.png` | `4b39eed` | phone 1320 × 2868 · iPad 2048 × 2732 | Fresh save: "Collected 1 of 410", "409 skins left", crate VOLCANO, rarity Common selected, "Showing 5 of 410" (Magma Lamp, Ash Puff, Steam Vent, Fire Gem, Rock Heap, all Locked); card fits viewport; no a11y cue; no toast; no CJK. |
| 9 | REAL ODDS (before an open) | `slot-09-phone.png` | `slot-09-ipad.png` | `4b39eed` | phone 1320 × 2868 · iPad 2048 × 2732 | Pre-open REAL ODDS view: SHOP, SPARKS 5,020 unchanged, REAL ODDS / PER OPEN, "VOLCANO CRATE · SAME ODDS IN EVERY CRATE", five exact rows — Common 49.9% / 1 in 2.004 / +5, Uncommon 30% / 1 in 3.333 / +10, Rare 15% / 1 in 6.667 / +20, Epic 5% / 1 in 20 / +40, Secret 0.1% / 1 in 1,000 / +50 — plus refunds line and fixed-odds note; no spin/reveal view; no dev panel; no overlap; no CJK. Opened via `showOddsPanel()` on the `4b39eed` dev server (see above). |
| 10 | Leaderboard | `slot-10-phone.png` | `slot-10-ipad.png` | `4b39eed` | phone 1320 × 2868 · iPad 2048 × 2732 | Worker rows: 1 TESTPILOT YOU 55, 2 RIVAL01 24; tabs THIS WEEK* / TODAY / ALL TIME / Steady field on one row; footer inside the card and inside phone viewport (footer bottom 780 px vs card bottom 797 px; iPad 960 px vs 981 px); loading/offline/hidden-name/rival note hidden; no toast; no CJK. |

## File detail

- `slot-01-*` Home: fresh empty-campaign save, BEST 39, SPARKS 5,000, Play, Continue INFINITE, campaign 0% (NEXT: LEVEL 1), four mode cards and all menu tiles; bottom line "Start a streak today." (page copy, not a toast).
- `slot-02-*` Run: Campaign Level 1 "First Light" live at 29 s, orb, star, hazard and both touch pads visible.
- `slot-03-*` Campaign: First Light chapter with levels 01–06 cleared (stars and bests), 07 Laser Line next, 08–10 locked; phone shows Levels 11–13 header at the scroll edge, iPad shows through Levels 31–40.
- `slot-04-*` Quick Match: live race, two score bars, ship and red hazards on the playfield; no ready/search/waiting panel, no countdown, no result card. The post-capture state check confirmed the race was still live after the PNG was written (timer 4:55, both scores above 0, no result).
- `slot-05-*` Duel lobby: pre-create entry state. Phone card bottom ≈ 741 px, iPad card fits, waiting panel hidden.
- `slot-06-*` Crates picker: phone top shows NEW THIS WAVE (Volcano, Arcade, Desert, Knight, Jungle, Clock Tower, Dream, Puzzle, Night Market, Fireworks) and LIVE CRATES from Spaceship; iPad is scrolled to the end (Clock Tower → Spellbook).
- `slot-07-*` Crate reveal: SPARKS 4,970 after one 50-spark open.
- `slot-08-*` Collection: card [12, 88.7, 428, 867.3] at 440 × 956 and [152, 379.5, 872, 986.5] at 1024 × 1366; detail sheet closed.
- `slot-09-*` REAL ODDS: `#loot-view-odds` visible, `#loot-view-spin`, `#loot-view-reveal` and the compact `#loot-spin-odds` panel hidden; balance stayed SPARKS 5,020 (no open, no spend). On iPad the rows are wide and compact, with all five rows, the refunds line and the fixed-odds note fully on screen.
- `slot-10-*` Leaderboard: phone tabs "THIS WEEK" and "Steady field" wrap to two lines with no clipping (the `4b39eed` small-phone fix); card and footer fit inside 956 px. iPad card [212, 384.8, 812, 981.2].

## Checks run on all 20 files

- PNG headers confirm sizes: all 10 phone files are 1320 × 2868 and all 10 iPad files are 2048 × 2732.
- No cut or clipped text (every visible text line checked against the viewport and clipping ancestors); no overlapping cells in odds rows; no horizontal document overflow at either size.
- No Chinese/CJK characters in any visible text; HTML `lang` is `en`; no achievement toast; no accessibility cue; no error banners.
- No console or page errors from the app on slots 1–10 (worker API calls routed only for slots 4 and 10). Slot 9 used the `4b39eed` Vite dev server with the normal HMR client; no dev/debug overlay was visible.

## Still needs RIGBY

1. **Slot 9 REAL ODDS entry point.** At `4b39eed` the full pre-open REAL ODDS view exists (`#loot-view-odds`, with the exact 1-in lines) but has no visible button: the ODDS button was removed in `13bab7e`, and the crate sheet only shows compact percentages. This set opens it with `showOddsPanel()` via the dev `?debug` hook before any open. RIGBY should add a visible entry point (for example an Odds button on the crate sheet) so slot 9 can be captured from a normal user path; no pixels would need to change beyond that button.
2. **Slot 5 Duel lobby waiting room on phone.** The waiting-room card at `4b39eed` is 1029 px tall in a 956 px viewport (`.duel-lobby` scrolls, but top or bottom text is clipped at any scroll position). This set uses the pre-create lobby state, which fits. RIGBY should make the waiting-room state fit 440 × 956 if a waiting-room shot is wanted.
