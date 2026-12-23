# Store screenshot map — final order

One 10-slot set from build `79a9f3519611f9c8a97a94cb0eb9b5d7666fdcc7` (short `79a9f35`). All 20 PNGs in this folder come from that build. They were added in `0aef47b` and merged into `feature/release-merge` in `595485c`.

- Sizes: **phone** = iPhone 6.9-inch, 1320 × 2868 (440 × 956 @3); **iPad** = iPad 13-inch, 2048 × 2732 (1024 × 1366 @2).
- Files: `slot-01-phone.png` to `slot-10-phone.png` and `slot-01-ipad.png` to `slot-10-ipad.png`. All are 8-bit RGB PNGs with no alpha channel and are under 5 MB.
- Capture: `scripts/capture-store-slots.mjs` captured all 10 slots in one run from the built `dist` at `79a9f35`. `/api/*` requests went to the local Worker with an in-memory database (seeded rows `TESTPILOT` 55 and `RIVAL01` 24, Steady Field). All screens were reached through visible buttons. No Vite dev server and no `?debug` hook were used.
- Contexts: English UI (`lang=en`, `locale=en-US`), `isMobile`, `hasTouch`, `colorScheme=dark`, fresh browser context for each image. No Chinese/CJK text, no dev panel, no toast, no cut text, no scrollbars, no legal placeholders.
- Capture-only styles in the test page (not in shipped CSS): slot 3 padded the list to stop on whole rows; slot 5 phone used CSS `zoom: 0.89` and 20 px top/bottom padding so the waiting-room card and legend fit 440 × 956; slot 6 padded the picker top on phone and bottom on iPad so it stops on whole rows above the Crate odds button.
- Seed: fresh save with `TESTPILOT`, BEST 55, SPARKS 5,020, starter skin only, levels 1–6 cleared with 3 stars each, all 16 achievements pre-seeded, all 41 crates marked seen. Slot 4 uses a second seeded client `RIVAL01`.

## Final 10-slot map

| Slot | Screen | Phone file | iPad file | Source build | Size | Shown |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Home / Play | `slot-01-phone.png` | `slot-01-ipad.png` | `79a9f35` | phone 1320 × 2868 · iPad 2048 × 2732 | Home with Play, BEST 55, SPARKS 5,020, CAMPAIGN 6% / NEXT: LEVEL 7 (Continue hidden with this seed). |
| 2 | Run (Campaign level 07 live play) | `slot-02-phone.png` | `slot-02-ipad.png` | `79a9f35` | phone 1320 × 2868 · iPad 2048 × 2732 | Live Campaign level 07 LASER LINE run: SCORE 260, BEST 260, NEW BEST!, 35 s, hazards and touch pads. |
| 3 | Campaign | `slot-03-phone.png` | `slot-03-ipad.png` | `79a9f35` | phone 1320 × 2868 · iPad 2048 × 2732 | Campaign list with Level mastery, 6/100 cleared, cleared 01–06, current 07 LASER LINE and locked later levels. |
| 4 | Quick Match | `slot-04-phone.png` | `slot-04-ipad.png` | `79a9f35` | phone 1320 × 2868 · iPad 2048 × 2732 | Live Quick Match race: QUICK MATCH HUD, You 38, 4:56, Opponent 29; TESTPILOT vs RIVAL01. |
| 5 | Duel waiting room | `slot-05-phone.png` | `slot-05-ipad.png` | `79a9f35` | phone 1320 × 2868 · iPad 2048 × 2732 | Duel waiting room with room code (TJDB phone, GEP9 iPad), TESTPILOT host, Waiting opponent, tier buttons and power-up legend. |
| 6 | Crates picker | `slot-06-phone.png` | `slot-06-ipad.png` | `79a9f35` | phone 1320 × 2868 · iPad 2048 × 2732 | Crates picker with All filter, 41 crates, NEW THIS WAVE (phone), LIVE CRATES, SPARKS 5,020 and Crate odds button. |
| 7 | Crate reveal | `slot-07-phone.png` | `slot-07-ipad.png` | `79a9f35` | phone 1320 × 2868 · iPad 2048 × 2732 | Volcano crate reveal: SPARKS 4,970, NEW SKIN, Steam Vent (phone) / Ash Puff (iPad), prices and Crate opened cue. |
| 8 | Collection | `slot-08-phone.png` | `slot-08-ipad.png` | `79a9f35` | phone 1320 × 2868 · iPad 2048 × 2732 | Collection filtered to VOLCANO / Common: Collected 1 of 410, Showing 5 of 410 and five Locked cards. |
| 9 | Crate odds | `slot-09-phone.png` | `slot-09-ipad.png` | `79a9f35` | phone 1320 × 2868 · iPad 2048 × 2732 | Crate odds page opened through the visible Crate odds button before any open: fixed-odds note, five odds rows, duplicate refunds line and SPARKS 5,020. |
| 10 | Leaderboard | `slot-10-phone.png` | `slot-10-ipad.png` | `79a9f35` | phone 1320 × 2868 · iPad 2048 × 2732 | STEADY FIELD leaderboard: TESTPILOT 55 (Steady, YOU) rank 1 and RIVAL01 24 (Steady) rank 2. |

## Checks

- `npm run store:shots:check` passes on `feature/release-merge` at `b0dcab1`: 20/20 PNGs present, all phone files 1320 × 2868 portrait, all iPad files 2048 × 2732 portrait, 20/20 SHA-256 values match `docs/store-screenshots-upload-1.0.1.md`, and slot-01 to slot-10 are complete and unique in both sets.
- Byte sizes and SHA-256 values for every file are in `docs/store-screenshots-upload-1.0.1.md`.
- Script checks and the full-size visual review are in `docs/store-screenshots-v2.md`.
- Slot 9 has a visible entry point (`#btn-loot-odds-picker`, "Crate odds"), so no debug hook is needed.
