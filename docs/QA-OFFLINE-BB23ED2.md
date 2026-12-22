# QA: offline proof on release head `bb23ed2`

- Date: 2026-12-22
- Release head under test: `feature/release-merge` at `bb23ed257a3dd32c393fc185941d732276694bbe`
- QA branch: `qa/offline-proof-bb23ed2`
- Proof harness: `qa/offline-proof-1.0.1.mjs`, cherry-picked from `test/offline-proof` tip `30a4d05` as commit `468c47b`.
- The release branch did not gain the `test/offline-proof` commit.
- Browser: Playwright Chromium (headless), viewport 390x844.
- `main` was not touched. `legal-tokens.json` was not changed.

## Verdict

**PASS.** The offline proof passes **138 of 138 checks** (exit 0) on `bb23ed2`.
All gates pass, except `npm run release:check`, which fails only on the 6 legal placeholders.
The merge of `fix/offline-shell` changed no gameplay, save or UI file.

## 1. Offline proof on `bb23ed2`

Command (run from the repo root, on branch `qa/offline-proof-bb23ed2` at `468c47b`):

```bash
node qa/offline-proof-1.0.1.mjs --out /tmp/bt/offline-bb23
```

Sandbox note: Chromium in this Linux sandbox needs the same font and library
environment as the browser suite:

```bash
LD_LIBRARY_PATH=/tmp/neon-libs/usr/lib/x86_64-linux-gnu \
FONTCONFIG_FILE=/tmp/neon-fonts-cjk.conf \
node qa/offline-proof-1.0.1.mjs --out /tmp/bt/offline-bb23
```

Without this environment, Chromium stops on a font error (SIGTRAP) before the
app loads. The harness only builds its own font config when `FONTCONFIG_FILE`
is not set and `/tmp/neon-libs/usr/share/fonts` exists. This is a sandbox
setup point, not an app failure.

The fresh run writes to `/tmp/bt/offline-bb23/` (not committed).
The reference copy from the original proof run stays in `docs/offline-proof-1.0.1/`.

### Builds tested

The harness builds two bundles from this checkout:

| Bundle | Mode | Build id | Shell cache | Precache entries |
| --- | --- | --- | --- | --- |
| V1 | production | `ddc73531dee8ae17` | `nd-shell-ddc73531dee8ae17` | 79 |
| V2 | staging | `f325bf6b8e23c65d` | `nd-shell-f325bf6b8e23c65d` | 79 |

### Result: 138 checks, 138 passed, 0 failed

| Requirement | Result | Measured on `bb23ed2` |
| --- | --- | --- |
| First load online fills the cache | PASS | Home boots in 346 ms. Service worker is active. `nd-shell-<V1>` holds 79 entries and matches the built precache list. |
| Airplane mode boots Home | PASS | Offline reload boots to Home in 324 ms. Offline chip says "Offline". The page is served by the service worker. |
| Level 1 plays and ends offline | PASS | Campaign level list opens. Level 1 starts, takes drag input, and ends with a result card. The browser stays offline through the run. |
| The save updates | PASS | Offline Campaign result changes `localStorage` `save/campaign`. |
| Leaderboard shows a calm offline note | PASS | Note: "Leaderboard needs a connection. Your scores are saved on this device." No spinner, no error card, appears in 56 ms. |
| Quick Match shows a calm offline note | PASS | Note: "Duels need a connection. You can play levels and Infinite offline." No spinner, shows in 66 ms. |
| No broken screen or endless spinner when online flag is stale or API hangs | PASS | With the browser flag online and requests blocked: calm error card in 74 ms, Quick Match calm panel in 63 ms. With a hanging `/api/scores`: slow line and Retry near 8 s, calm error card at 10044 ms, no spinner. |
| A later update takes over the waiting worker once, with no reload and no banner | PASS | Online reload loads V2 in 327 ms. V2 worker installs and fills `nd-shell-<V2>` in 2445 ms. It takes over in 3332 ms with no banner shown (`bannerHidden: true`). Only one shell cache remains (`nd-shell-<V2>`). Later offline and online reloads stay on V2 and Home. |
| Offline cold open and errors | PASS | A new page opened offline boots to Home on V1. 0 server requests in airplane mode. 0 page errors, 0 console errors, 0 failed requests and 0 HTTP errors during the update path. |

Full counts from `results.json`: `checks.total = 138`, `checks.passed = 138`,
`checks.failed = 0`, `failures = []`, `fatal = null`.

## 2. Gates on `bb23ed2`

| Gate | Exit code | Result |
| --- | --- | --- |
| `npm run typecheck` | 0 | pass |
| `npm run test:unit` | 0 | 411 of 411 pass |
| Worker unit tests | 0 | 89 of 89 pass |
| vitest (`NODE_OPTIONS=--max-old-space-size=4096 --maxWorkers=4 --testTimeout=15000`) | 0 | 113 files, 1290 tests pass |
| `npm run build` | 0 | pass |
| `npm run release:check` | 1 | fails only on the 6 legal placeholders (see below) |
| Browser suite | 0 | 60 of 60 tests pass |

`release:check` output: exactly 6 hits, all in the legal pages:

- `dist/privacy.html`: `{{CONTACT_EMAIL}}`, `{{GOVERNING_LAW}}`
- `dist/support.html`: `{{CONTACT_EMAIL}}`, `{{GOVERNING_LAW}}`
- `dist/terms.html`: `{{CONTACT_EMAIL}}`, `{{GOVERNING_LAW}}`

No other failure appears.

## 3. File check against `2d80ea2`

`git diff --name-status 2d80ea2 468c47b` holds only these groups:

1. The iOS wrapper merge (`0d2b11d`): `.gitignore`, `capacitor.config.ts`, `codemagic.yaml`, removal of the tracked `ios/` folder, and the rename of `Info.plist` and `LaunchScreen.storyboard` to `native/ios/`.
2. `docs/WRAPPER-FIRST-RUN-1.0.1.md` (commit `5430a62`).
3. The `fix/offline-shell` merge (`bb23ed2`): `src/pwa/updatePrompt.ts`, `tests/update-prompt.test.ts`, `docs/UPDATE-UX-1.0.1.md`, and 24 files under `docs/update-ux-1.0.1/`.
4. This QA branch's cherry-pick (`468c47b`): `docs/OFFLINE-PROOF-1.0.1.md`, `qa/offline-proof-1.0.1.mjs`, and 19 files under `docs/offline-proof-1.0.1/` (17 images, 2 result files).

The only source file that differs from `2d80ea2` is `src/pwa/updatePrompt.ts` (16 lines added, 1 removed) from `fix/offline-shell`.
No gameplay, save or UI file differs.
`legal-tokens.json` is unchanged.
No unexpected file change was found.
