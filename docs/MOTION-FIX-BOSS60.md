# BOSS 60 ECHO CORE motion fix

- Branch: `fix/motion-boss60`, from `origin/feature/release-merge` at `86b20eb`.
- State: branch only. No merge. No deploy. `main` is not touched.
- Scope: BOSS 60 ECHO CORE bars only. No timing, hitbox, count or difficulty change.

## 1. What was wrong

The motion audit on `qa/motion-audit` (`febbb75`) measured BOSS 60 ECHO CORE at 390x844 and 1024x768.
The audit called the two wide salmon bars "sweeper bars". They are the ECHO CORE gate bars that carry the safe gap down the field.

In the default setting the field mean luminance swings from about 5 to 38.
Red covers up to 16 to 20 % of the field at 390x844.
Field brightness turns 8 to 24 times per second at a 4/255 swing at 390x844.
Reduce Motion and Calm Play did not change these values.

The fix also covers the P3 side sweepers (`drawBoss4Sweepers`), because they are BOSS 60 bars too.

## 2. What each setting does

| Setting | Gate bars (wide salmon bars) | P3 side sweepers (orange small bars) |
|---|---|---|
| Default (Reduce Motion off, Calm Play off) | Unchanged. Bars follow the engine hitbox, same fill, stroke, hazard marks and green trail. | Unchanged. Bars follow the engine hitbox at 496 px/s. |
| Reduce Motion (setting or OS) | Hold still. Each gate is drawn at a fixed place 110 world units above the player plane (`top = player.y - 110 - gate height`). The gap and chevron stay visible. No slide, no bob, no trail. Full opacity for a clear telegraph. | Hold still at the middle of the side corridor (`x = (minX + maxX) / 2`). Full opacity. |
| Calm Play only | Slower and dimmer. Vertical travel is compressed toward the player plane: `yDraw = player.y + (yTrue - player.y) * 0.4`. The drawn bar moves at 0.4x speed and is always on screen. Bar and gap markers use alpha 0.5 (dimmer). | Slower and dimmer. The bounce uses 0.4x speed and alpha 0.5. |
| Reduce Motion + Calm Play | Reduce Motion wins. Bars hold still at full opacity, as in Reduce Motion. | Hold still at full opacity. |

Details:

- A gate group can leave a 1-frame gap at a group change. Reduce Motion and Calm Play hold the last gate for that frame (maximum 0.15 s, never during clear) so the bars do not blink.
- The engine still owns the hitbox. The engine moves gates at 1040 / 1140 / 1240 px/s and side sweepers at 496 px/s in every setting. The renderer only changes the drawn position and opacity. There are still 45 gates and 8 sweepers with the same gaps, widths and times.
- The engine now copies `spawnTime` into the P3 sweeper runtime record so the renderer can draw the Calm Play bounce. This is data only. It does not change the simulation.
- The app already sets effective Reduce Motion to true when Calm Play is on. `Renderer.setReducedMotion(value, setting)` now takes the real Reduce Motion source (`baseReduced`) as a second value. That lets Calm Play draw slower and dimmer bars, while a real Reduce Motion setting still wins.

Files changed: `src/game/renderer.ts`, `src/game/game.ts`, `src/game/engine.ts`.
New test: `tests/boss-60-motion-bars.test.ts`.

## 3. Before and after measurements

Harness: `plans/motion-audit/bosswatch.mjs` (branch `qa/motion-audit`).
Each run starts BOSS 60, enables debug god mode for the measurement only, then records 6 s of the canvas at every animation frame on a 48x36 grid.
"Before" = rerun of the audit data on `86b20eb` (`qa/motion-audit` commit `febbb75`).
"After" = this branch. All runs at 60 fps, errors 0.

Terms: mean = field mean luminance (0 to 255). Red = area that matches the audit red test. Turns/s(4) = most turns in any 1 s window with a 4/255 swing. Turns/s(3) = same with a 3/255 swing. MAD = mean absolute frame-to-frame grid change.

### 390x844

| Config | State | Field mean range | Red max % | Turns/s (4/255) | Turns/s (3/255) | MAD |
|---|---|---|---|---|---|---|
| Default | Before | 5.25 to 37.82 | 16.3 | 8 | 15 | 3.56 |
| Default | After | min 5.25, max 37.70 to 39.47 (3 runs) | 14.4 to 16.3 | 10 to 23 (3 runs) | 15 to 28 (3 runs) | 3.49 to 3.53 |
| Reduce Motion | Before | 5.25 to 32.55 | 19.7 | 9 | 20 | 3.48 |
| Reduce Motion | After | 5.25 to 10.10 | 4.3 | 0 | 0 | 0.04 |
| Calm Play | Before | 5.25 to 34.47 | 19.3 | 24 | 34 | 3.52 |
| Calm Play | After | 5.25 to 13.26 | 0 | 0 | 0 | 0.96 |

### 1024x768

| Config | State | Field mean range | Red max % | Turns/s (4/255) | Turns/s (3/255) | MAD |
|---|---|---|---|---|---|---|
| Default | Before | 8.86 to 31.59 | 13.7 | 2 | 4 | 5.98 |
| Default | After | min 8.86, max 29.86 to 31.91 (3 runs) | 13.7 to 13.9 | 0 to 4 (3 runs) | 4 to 14 (3 runs) | 5.31 to 5.32 |
| Reduce Motion | Before | 8.95 to 29.01 | 13.8 | 2 | 12 | 5.59 |
| Reduce Motion | After | 8.95 to 20.03 | 5.2 | 0 | 0 | 0.07 |
| Calm Play | Before | 8.95 to 30.29 | 13.9 | 4 | 12 | 5.54 |
| Calm Play | After | 8.95 to 19.51 | 0 | 2 | 2 | 1.50 |

Notes:

- Default uses the same drawing code before and after. The default rows show the run-to-run spread over 3 runs (timing of the 6 s window changes which gate is on screen). The values stay in the audit band.
- Reduce Motion at 390 and 1024 has zero turns at the 1/255, 3/255 and 4/255 swings. The bars appear once and then hold still.
- Calm Play at 1024 has 2 turns/s at the 3/255 and 4/255 swings. This is the slow 0.4x bar crossing the sample rows. It is lower than the 12 turns/s before at the 3/255 swing and 4 turns/s at the 4/255 swing.
- Full-page cast frame means also drop. At 390, cast mean range is 15.92 to 31.26 (default), 18.89 to 25.94 (Reduce Motion) and 18.89 to 26.00 (Calm Play). At 1024, it is 14.87 to 35.75 (default), 16.58 to 27.03 (Reduce Motion) and 16.58 to 26.82 (Calm Play).

Screenshots (not committed): `plans/motion-audit/screenshots/boss-60-{390,1024}-{normal,rm,calm-full}-{1..6}s.png`.
At 2 s, Reduce Motion shows the bars still above the player with the gap and chevron. Calm Play shows the bars dimmed near the player plane. Default is unchanged.

## 4. Winnability evidence

### 4.1 Engine scripted runs

- `npm run boss4:check`: pass. It runs the full fight with a scripted gap-following input in default, Calm Play, Reduce Motion and both. Each run wins 45 pips in 37.15 s. Gate, sweeper and phase log signatures are equal. P3 sweepers stay at 496 px/s and never enter the gap span (649 samples).
- `tests/boss-04-echo-core.test.mjs`: pass in the full vitest gate. It asserts the same clear for normal, calm, reduce and both, plus crash/revive behavior.
- `tests/boss-60-motion-bars.test.ts` (new): 4 tests pass. They check the default bars follow the hitbox with alpha 1, Reduce Motion holds the bars still while the hitbox moves, Calm Play draws at 0.4x speed and alpha 0.5, Reduce Motion wins when both are on, and P3 side sweepers do the same.

### 4.2 Browser bot clear

Harness: `plans/motion-audit/winnability.mjs` (local evidence, not committed).
The bot starts BOSS 60 with `debugStartLevel(60)` and then plays live. It does not call `debugGod` or `debugWin`. It reads the current gate gap from the engine and sends `ArrowLeft` / `ArrowRight` key events through the real `InputController`.

| Size | Setting | Result | Time | Pips | Waves cleared | Clean exits | Sweeper spawns | Errors |
|---|---|---|---|---|---|---|---|---|
| 390x844 | Default | screen clear, won | 37.18 s | 45 | 45 | 45 | 8 | 0 |
| 390x844 | Reduce Motion | screen clear, won | 37.17 s | 45 | 45 | 45 | 8 | 0 |
| 390x844 | Calm Play | screen clear, won | 37.17 s | 45 | 45 | 45 | 8 | 0 |
| 1024x768 | Default | screen clear, won | 37.17 s | 45 | 45 | 45 | 8 | 0 |
| 1024x768 | Reduce Motion | screen clear, won | 37.17 s | 45 | 45 | 45 | 8 | 0 |
| 1024x768 | Calm Play | screen clear, won | 37.18 s | 45 | 45 | 45 | 8 | 0 |

All 6 runs end on the clear screen with `The echo fades.` and 45 clean gate exits. Each run takes the same time as the schedule (expected clear at 37.15 s) in every setting. Raw JSON: `plans/motion-audit/out/winnability-60-*.json` (local, not committed).

## 5. Verdict on the 1024 Calm Play 9 to 27 fps result

Verdict: harness limit, not a real app frame-rate limit.

How this was checked:

1. The old audit ran jobs in parallel (2 at a time; job logs in `/tmp/motion-logs` overlap). The old `play-1024x768-calm-full.json` also had low rAF counts in the same probes (for example `runComboStar`: 13 frames). The old cast fps values (9.4 to 27.3, and 3.3 in crate reveal) were CDP screencast frame counts.
2. CDP screencast only sends a frame when the page changes. Calm Play turns many CSS and canvas effects off on purpose. Under Calm Play a static screen (such as crate reveal) sends only 6 frames over about 2 s (3.3 fps) while the app still responds to clicks. So screencast frame count is not a frame-rate meter for a static Calm screen.
3. New check in isolation (one browser, no parallel jobs) at 1024x768, level 1 and level 60, 3 s each, with rAF count, engine simulation time and CDP cast together:

| Level | Setting | rAF fps | Engine time / wall time | Cast fps |
|---|---|---|---|---|
| 1 | Default | 58.5 | 3.02 / 3.01 | 59.3 |
| 1 | Reduce Motion | 59.9 | 3.02 / 3.01 | 60.3 |
| 1 | Calm Play | 59.7 | 3.02 / 3.01 | 60.3 |
| 60 | Default | 58.6 | 3.02 / 3.02 | 59.3 |
| 60 | Reduce Motion | 58.8 | 3.02 / 3.01 | 59.7 |
| 60 | Calm Play | 58.5 | 3.02 / 3.01 | 58.7 |

4. The after bosswatch run at 1024x768 Calm Play also reports 59.5 rAF fps and 59.5 cast fps.

So the app runs at full speed under Calm Play at 1024x768. The 9 to 27 fps numbers come from the old screencast metric under parallel job load, not from the app.

## 6. Full gate

- Vitest: `NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000` -> exit 0. 112 files, 1282 tests passed.
- `npm run build` -> exit 0.
- `npm run boss4:check` -> exit 0.
- `npm run release:check` -> exit 1 with exactly the 6 allowed legal placeholders:
  `dist/privacy.html`, `dist/support.html`, `dist/terms.html` each contain `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}`. No other forbidden string was found.

## 7. Not checked

- Real iPad / WebKit rendering and a real 120 Hz display were not checked. This fix was measured with Playwright headless Chromium at 60 fps.
- No real device frame-rate measurement was done. See section 5 for the isolated Chromium check.
