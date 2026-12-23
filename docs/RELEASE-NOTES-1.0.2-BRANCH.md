# Release notes: 1.0.2 prep branch

## What this branch is

- Branch: `release/1.0.2-prep`
- SHA: `b3a60166dfdc657fdf9ce6992c5db10bfe37a947`
- Cut from `main` at `9b2e0b7`.
- It contains the whole 1.0.1 release line.
- It also contains the 1.0.2 changes below.
- It is not merged to `main`. Nothing is deployed.

## 1.0.2 changes

- One Chinese label per thing: `无限模式` is the only name for Infinite mode. Files: `src/game/strings.ts`, `src/game/uiStrings.ts`, `src/game/badges.ts`, `src/i18n.ts`, `src/ui/quickMatch.ts`, `index.html`, `tests/zh-labels.test.mjs`.
- Calm softer effects is `柔和效果` everywhere. Files: `src/game/strings.ts`, `public/help/zh/` (5 pages), `tests/zh-labels.test.mjs`.
- 4 Chinese help pages use the live labels: `troubleshooting.html`, `score-not-posted.html`, `leaderboard.html`, `index.html`. Folder: `public/help/zh/`.
- 2 flaky test files made deterministic: `tests/last-20-runs.test.ts` and `tests/wave5b-counters.test.ts`. Fixed test date, offline `fetch` stub, no real clock in frame stepping.
- iPad screenshot wording fixed in the store docs. Files: `docs/store-screenshots-upload-1.0.1.md`, `store/README.md`. The 1.0.1 build is iPhone-only. Upload phone screenshots only.

## Checks on this branch

Passed on `b3a6016`:
- `npm run typecheck`: exit 0
- `npm run test:unit`: 446 tests passed
- `npm run test:vitest`: 114 files, 1292 tests passed
- `npm run build`: exit 0
- `npm run ios:precheck`: exit 0. It reports version 1.0.1, build 1, iPhone-only.

Not passing:
- `release:check` is not green. It fails on 2 empty legal values in `legal-tokens.json` (`CONTACT_EMAIL`, `GOVERNING_LAW`). This showed as 6 placeholder matches in the built privacy, support and terms pages. `release:check` was not run on this branch.

## Owner decisions before shipping 1.0.2

- Fill the 2 legal values in `legal-tokens.json`.
- Bump the version from 1.0.1 to 1.0.2.
- Say if you want the 30 s safety limit kept in the slow test files.

## Not proven yet

- No Mac build yet.
- No run on a real iPhone yet.
- Nothing here is tested on a device.
