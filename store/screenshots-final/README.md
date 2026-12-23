# Final store screenshots

Source build for the 20 PNGs: `79a9f3519611f9c8a97a94cb0eb9b5d7666fdcc7` (short `79a9f35`).

The App Store build is iPhone only and portrait only, so upload only the 10 phone PNGs (`slot-XX-phone.png`) for this release. The 10 iPad PNGs (`slot-XX-ipad.png`) stay in this folder for a future iPad build and are not required for the iPhone-only app (an iPad portrait lock needs `UIRequiresFullScreen`, which iPadOS 26 ignores, so Apple can reject the build). The files are committed on `feature/release-merge` (added in `0aef47b`, merged in `595485c`). The release branch head and gate results are in `docs/RELEASE-GATE-1.0.1.md`.

Sizes:
- phone: iPhone 6.9-inch, 1320 × 2868 (`slot-XX-phone.png`)
- ipad: iPad 13-inch, 2048 × 2732 (`slot-XX-ipad.png`)

| Slot | Screen | Phone file | iPad file |
| --- | --- | --- | --- |
| 1 | Home / Play | `slot-01-phone.png` | `slot-01-ipad.png` |
| 2 | Run | `slot-02-phone.png` | `slot-02-ipad.png` |
| 3 | Campaign | `slot-03-phone.png` | `slot-03-ipad.png` |
| 4 | Quick Match | `slot-04-phone.png` | `slot-04-ipad.png` |
| 5 | Duel lobby | `slot-05-phone.png` | `slot-05-ipad.png` |
| 6 | Crates picker | `slot-06-phone.png` | `slot-06-ipad.png` |
| 7 | Crate reveal | `slot-07-phone.png` | `slot-07-ipad.png` |
| 8 | Collection | `slot-08-phone.png` | `slot-08-ipad.png` |
| 9 | Crate odds | `slot-09-phone.png` | `slot-09-ipad.png` |
| 10 | Leaderboard | `slot-10-phone.png` | `slot-10-ipad.png` |

All images are English only. See `SHOT-LIST.md` for the full map and checks.

Run `npm run store:shots:check` before upload. It checks all 20 files against `docs/store-screenshots-upload-1.0.1.md` (names, pixel sizes and SHA-256 values).
