# Clean room step 4 - Store screenshots

Checked on `feature/release-merge` at `b0dcab12d23bff243ecab09fe7679db4adb95dc2` (`b0dcab1`).

- `store/screenshots-final/` has 20 PNGs plus `README.md` and `SHOT-LIST.md`. The files are committed on the branch.
- All 10 phone files are 1320 x 2868 portrait and all 10 iPad files are 2048 x 2732 portrait. No slot is missing.
- Source build for the 20 PNGs: `79a9f3519611f9c8a97a94cb0eb9b5d7666fdcc7` (`79a9f35`). They were added in `0aef47b` and merged into `feature/release-merge` in `595485c`.
- `npm run store:shots:check` passes at `b0dcab1`: 20/20 PNGs present, phone and iPad sizes right, 20/20 SHA-256 values match `docs/store-screenshots-upload-1.0.1.md`, and slot-01 to slot-10 are complete and unique in both sets.
- `store/screenshots-final/README.md`, `store/screenshots-final/SHOT-LIST.md`, `store/README.md` and `docs/store-screenshots-upload-1.0.1.md` name source build `79a9f35`.
- `scripts/capture-store-slots.mjs` captures all 10 slots (20 PNGs) in one run.
- Byte sizes and SHA-256 values for every file are in `docs/store-screenshots-upload-1.0.1.md`.

An earlier rehearsal at `19c5f1f` listed a different byte-size table and described a mix of old and new builds. That is not the current state. On release day, all 20 PNGs are captured again from the merged `main` build (step 6 of `docs/RELEASE-DAY-1.0.1.md`). The current gate is in `docs/RELEASE-GATE-1.0.1.md`.
