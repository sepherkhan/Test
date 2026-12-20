# Store screenshots upload 1.0.1

Release image set for App Store Connect. Source build: `79a9f3519611f9c8a97a94cb0eb9b5d7666fdcc7` (`79a9f35`). The set was added on `fix/store-shots-final` (`0aef47b`) and merged into `feature/release-merge` in `595485c`. The release head and gate results are in `docs/RELEASE-GATE-1.0.1.md`.

All 20 PNGs are committed under `store/screenshots-final/`. Every file is a 24-bit RGB PNG (color type 2, no alpha) under 5 MB; no file needed re-encoding.

## App Store Connect size names (checked 20 December 2026)

Source: Apple App Store Connect Help, "Screenshot specifications":
https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications?lang=en

- **Phone section: `6.9" Display`** under iPhone. Accepted portrait size: **1320 × 2868**. This is the exact section name Apple uses (not "6.9-inch iPhone"). Put the `slot-XX-phone.png` files in `6.9" Display`.
- **iPad section: `13" Display`** under iPad. Accepted portrait sizes: **2064 × 2752** and **2048 × 2732**. Our `slot-XX-ipad.png` files are 2048 × 2732, so they belong in `13" Display`; Apple lists this size as accepted for the 13" Display slot.
- **Current requirement note:** Apple's current "Required device sizes" lists at least one screenshot for **`iPhone with Dynamic Island (medium display)`** (portrait 1206 × 2622 or 1179 × 2556) and **`13" Display`** if the app runs on iPad. The `6.9" Display` section is still listed and accepts 1320 × 2868; it is the large iPhone display set, and Apple says App Store Connect can scale a larger set down for smaller device sizes when the UI is consistent. Upload the phone files to `6.9" Display`; if App Store Connect shows a separate medium-display slot, use the slot label it shows and do not hand-resize these files into it.
- Apple accepts `.png`, `.jpg`, and `.jpeg` with no alpha channel or transparency. These PNGs are RGB with no alpha channel.

## Slots and destinations

| Slot | Phone file → App Store Connect | iPad file → App Store Connect | What the image shows |
| --- | --- | --- | --- |
| 1 | `slot-01-phone.png` → iPhone → `6.9" Display` | `slot-01-ipad.png` → iPad → `13" Display` | Home screen with Play, BEST 55, SPARKS 5,020 and CAMPAIGN 6% / NEXT: LEVEL 7. |
| 2 | `slot-02-phone.png` → iPhone → `6.9" Display` | `slot-02-ipad.png` → iPad → `13" Display` | Live Campaign level 07 LASER LINE run: SCORE 260, BEST 260, NEW BEST!, 35 s, hazards and touch pads. |
| 3 | `slot-03-phone.png` → iPhone → `6.9" Display` | `slot-03-ipad.png` → iPad → `13" Display` | Campaign list with Level mastery, 6/100 cleared, cleared 01–06, current 07 LASER LINE and locked later levels. |
| 4 | `slot-04-phone.png` → iPhone → `6.9" Display` | `slot-04-ipad.png` → iPad → `13" Display` | Live Quick Match race: QUICK MATCH HUD, You 38, 4:56, Opponent 29; TESTPILOT vs RIVAL01. |
| 5 | `slot-05-phone.png` → iPhone → `6.9" Display` | `slot-05-ipad.png` → iPad → `13" Display` | Duel waiting room with room code (TJDB phone, GEP9 iPad), TESTPILOT host, Waiting opponent, tier buttons and power-up legend. |
| 6 | `slot-06-phone.png` → iPhone → `6.9" Display` | `slot-06-ipad.png` → iPad → `13" Display` | Crates picker with All filter, 41 crates, NEW THIS WAVE (phone), LIVE CRATES, SPARKS 5,020 and Crate odds button. |
| 7 | `slot-07-phone.png` → iPhone → `6.9" Display` | `slot-07-ipad.png` → iPad → `13" Display` | Volcano crate reveal: SPARKS 4,970, NEW SKIN, Steam Vent (phone) / Ash Puff (iPad), prices and Crate opened cue. |
| 8 | `slot-08-phone.png` → iPhone → `6.9" Display` | `slot-08-ipad.png` → iPad → `13" Display` | Collection filtered to VOLCANO / Common: Collected 1 of 410, Showing 5 of 410 and five Locked cards. |
| 9 | `slot-09-phone.png` → iPhone → `6.9" Display` | `slot-09-ipad.png` → iPad → `13" Display` | Crate odds page with fixed-odds note, five odds rows, duplicate refunds line and SPARKS 5,020. |
| 10 | `slot-10-phone.png` → iPhone → `6.9" Display` | `slot-10-ipad.png` → iPad → `13" Display` | STEADY FIELD leaderboard: TESTPILOT 55 (Steady, YOU) rank 1 and RIVAL01 24 (Steady) rank 2. |

## Verified file list (after commit)

All 20 entries below were read from the committed files in `HEAD` and checked for PNG dimensions, file size in bytes and SHA-256.

- List length: **20**
- Largest file: `slot-01-ipad.png` at **1,267,332 bytes** (under 5 MB)
- Images re-encoded for size: **none**
- All files: PNG, 8-bit RGB (color type 2), no alpha channel, portrait

| File | Pixel size | File size (bytes) | SHA-256 |
| --- | --- | ---: | --- |
| `slot-01-phone.png` | 1320 × 2868 | 1,187,142 | `268bd3d38390cce50a5903079d2e417562d34158fcff6f280bdd3d35b0740e6f` |
| `slot-01-ipad.png` | 2048 × 2732 | 1,267,332 | `81f5a4b5ca5e1ad2cdf79a2b76bf2d54762921d092ebef36dde74174e0a10c04` |
| `slot-02-phone.png` | 1320 × 2868 | 797,447 | `f82ee1050d023e225ebf9147de63fe37c81d1ebf406fa62f8a8dcdf689246cf1` |
| `slot-02-ipad.png` | 2048 × 2732 | 631,443 | `4c0270279499ea6a81def94d7b367190114f2066ad7d5e08190f9fb4aa22d1b6` |
| `slot-03-phone.png` | 1320 × 2868 | 536,173 | `d379c91ae44600ed4e51595686751b6978839fde6c46122e24137d9f034f2b74` |
| `slot-03-ipad.png` | 2048 × 2732 | 746,611 | `4c6615add3b03a2f4ccc1621825929441264646fb5b9d60350b815677b012363` |
| `slot-04-phone.png` | 1320 × 2868 | 510,802 | `3472a1ada17de3077d1e92a934e2a84ad0f2b44216ff8d12c14cd3f399138234` |
| `slot-04-ipad.png` | 2048 × 2732 | 259,158 | `f56e8dde592c7295d043e0a1c49c4bc1367132c44bcb2aaab984c3cfc4ff5eac` |
| `slot-05-phone.png` | 1320 × 2868 | 184,481 | `53e4b0eafb0bb5b5d708fd6a16fddec064d54cfdcdac05d943fb51b4f6909197` |
| `slot-05-ipad.png` | 2048 × 2732 | 148,858 | `f21b81cdf25a8daa9d5bb39287316535e14f1ec94a2f41fc3b3ca0872862b13e` |
| `slot-06-phone.png` | 1320 × 2868 | 155,847 | `48ba71b7f590a2ff9711c53c1b6513d4ada65535f0bae4d89f5f2616e8434cb0` |
| `slot-06-ipad.png` | 2048 × 2732 | 216,626 | `bbe51107ba91e2f341d014766b62078cb7dea15d80020f4f84cf9ee188b87606` |
| `slot-07-phone.png` | 1320 × 2868 | 458,285 | `2fe6c2744998e550ac6b126412c1e783add713eae0e29accdbb242598fbaea37` |
| `slot-07-ipad.png` | 2048 × 2732 | 293,953 | `5dd78232b168b13e537ad6100395a9e0ae6925df4d0620279188a14e6dd647c7` |
| `slot-08-phone.png` | 1320 × 2868 | 305,076 | `58ba32df3044c09b552fd25b52d6e7d8c4001b2a4b5b1c889d6dcf591aceede2` |
| `slot-08-ipad.png` | 2048 × 2732 | 622,462 | `f58515db37664cde8a23bfc6c1775bc87344328d7bd022e7e0dd8aa198b30311` |
| `slot-09-phone.png` | 1320 × 2868 | 186,047 | `7bc47b19b60e3b22429bb5a944b4967f536a2339b15a9aed36b072a922f3270d` |
| `slot-09-ipad.png` | 2048 × 2732 | 136,341 | `219e132e365ea0cd386a6d1ed802a1f5e21646a3dee9a00c25fedce19acc75ba` |
| `slot-10-phone.png` | 1320 × 2868 | 608,186 | `92aab59b65629047f3023a623acf46c10809f7d901f3d17426441351a727f730` |
| `slot-10-ipad.png` | 2048 × 2732 | 823,633 | `d8a3a0b9c451e11c994bd21aaa90ea62055514531e1a32b42fc6828f0b852b3e` |

## How to get these onto the phone

Repository folder on GitHub:
https://github.com/sepherkhan/Test/tree/feature/release-merge/store/screenshots-final

Direct raw file pattern for each phone image:
`https://raw.githubusercontent.com/sepherkhan/Test/feature/release-merge/store/screenshots-final/slot-01-phone.png` (change the slot number `01`–`10`). After the release merge, use `main` in place of `feature/release-merge`.

Steps on an iPhone:

1. Connect the iPhone to the internet and open Safari.
2. Open the GitHub folder link above, tap a file such as `slot-01-phone.png`, then tap the download/raw button. You can also open the raw URL directly.
3. Long-press the image and tap **Save to Photos**, or tap **Share → Save Image**.
4. Repeat in slot order `slot-01-phone.png` through `slot-10-phone.png`. Do the same for the `ipad` files if you need them on the iPhone.
5. App Store Connect media upload is easiest in a desktop browser: open your app version → **App Store** → **Screenshots**, choose the `6.9" Display` section, and upload the saved phone files. Use the `13" Display` section for the iPad files.

## Check before upload

Run this exact command from the repository root before uploading any screenshot:

```bash
npm run store:shots:check
```

The command checks the 20 PNGs in `store/screenshots-final/` against this document. It fails with a clear message if a file is missing, is not phone 1320 × 2868 portrait or iPad 2048 × 2732 portrait, does not match its SHA-256 in this document, or if the slot names `slot-01` to `slot-10` are incomplete or duplicated. Do not upload if the check fails.

## Upload order (first image = Home screen)

Use the same order for phone (`6.9" Display`) and iPad (`13" Display`):

1. `slot-01-phone.png` / `slot-01-ipad.png` — Home screen with Play (first image)
2. `slot-02-phone.png` / `slot-02-ipad.png` — run in play
3. `slot-03-phone.png` / `slot-03-ipad.png` — Campaign list
4. `slot-04-phone.png` / `slot-04-ipad.png` — Quick Match
5. `slot-05-phone.png` / `slot-05-ipad.png` — Duel lobby with room code
6. `slot-06-phone.png` / `slot-06-ipad.png` — Crates picker
7. `slot-07-phone.png` / `slot-07-ipad.png` — Crate reveal
8. `slot-08-phone.png` / `slot-08-ipad.png` — Collection
9. `slot-09-phone.png` / `slot-09-ipad.png` — Crate odds
10. `slot-10-phone.png` / `slot-10-ipad.png` — Leaderboard
