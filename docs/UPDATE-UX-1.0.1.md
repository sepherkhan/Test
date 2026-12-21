# Update UX check — fix/offline-shell (1.0.1)

Date: 2026-12-21
Base: `fix/offline-shell` at `12d2b15a0bc485c8c981a48a8b51508fecade7b3`
Scope: local browser checks only. No merge, no deploy, no production change. No app source changed in this job; this report and `docs/update-ux-1.0.1/` are added.

## Short answer

- **The update bar is not dead code.** A normal player on an old page with a new build deployed still sees “Update ready. Tap to restart.” on **Home**, taps it, and reloads once into the new build. `SKIP_WAITING` is still sent by the tap.
- The fix's automatic `SKIP_WAITING` runs only when the **page already runs the same build as the waiting worker** (for example an online reload after an offline load). In that case the bar was already hidden before the fix, the page does not reload, and the worker catches up to the page.
- **One visibility gap (pre-existing, not caused by the fix):** the code releases the update line on result cards (`gameover`, `clear`, `fail`), but the line sits inside the Home screen. On the result card the line's `hidden` flag is false, yet the player cannot see it. The player sees the bar after returning to Home. Details are in check 2.
- **Recommendation:** **keep the bar and never auto-take over** for a new build. Keep the fix's same-build worker catch-up only (it does not reload and shows no bar).
- **In one plain line:** Keep the “Update ready. Tap to restart.” line and let the player tap it when a new version is ready, instead of restarting the game for them.

## Method and evidence

- Browser: Playwright Chromium (headless), 390 × 844, touch/mobile viewport.
- Three local builds from this checkout:
  - **V1**: production, `VITE_DEV_TOOLS=0`, build `c23f42b2168c91e0` (69 precache entries)
  - **V2**: staging, `VITE_DEV_TOOLS=0`, build `e3d9f9d51d5ec285` (69 entries)
  - **V3**: production build from a temp copy with a harmless HTML comment marker, build `183d84c82470bece` (70 entries)
- A local HTTP server serves the current build; `/api/*` is a small local mock returning one leaderboard row (`NOVA`, 12,345) and a 200 score response. No real site, D1 or Worker was touched.
- Each scenario starts with a clean browser context and a returning-player save. “Seed” means `localStorage` before the app loads; the app migrates it to save v3 on boot.
- Result: **86 / 86 checks passed**, 0 page errors, 0 unexpected console errors.
- Full log and raw results: `update-ux-1.0.1/run.log`, `update-ux-1.0.1/results.json`. Screenshots: `update-ux-1.0.1/*.png`.
- The temporary harness was removed before commit. The checks below use real DOM visibility (`getBoundingClientRect`, computed style), not only the `hidden` attribute. A page load counter in `sessionStorage` and `performance.timeOrigin` detect reloads.

---

## Check 1 — Online player mid-run when a new build is deployed

**Result: PASS.** The run finishes cleanly. The page does not reload and does not jump. In the normal case the fix does **not** post `SKIP_WAITING` during the run; V2 installs and waits until the player taps the bar.

What happened, step by step (V1 build `c23f42b2168c91e0` → V2 build `e3d9f9d51d5ec285`):

1. Player starts Infinite on V1. At `0:00` with score `11`, V2 is deployed and `registration.update()` runs (the same call the app makes when it returns to the foreground).
2. V2 worker installs and waits during the run: `waiting = installed`, V2 cache `nd-shell-e3d9f9d51d5ec285` filled with 69 entries; V1 cache also stays (69 entries). The active worker is still V1.
3. During the run: state stays `playing`; score `11 → 25`, timer `0:00 → 0:02`. Load counter stays `1`, `timeOrigin` is unchanged, and there is no navigation event. The bar is not visible.
4. The run ends naturally on the game over card after 0:22: final score **516**, new best 516, **+29 SPARKS**, save v3 with best **516** and SPARKS **343**, backup also v3. No page errors.
5. On the game over card the update line's class flag is released (`hidden = false`), but the bar is **not visible** because it is inside the Home screen. Returning to Home shows it.
6. Player taps “Update ready. Tap to restart.” on Home. Exactly one reload happens (load counter `1 → 2`, one navigation). V2 becomes active and only `nd-shell-e3d9f9d51d5ec285` remains. Settings shows **Build e3d9f9d51d5ec285**. The page runs exactly the V2 hashed scripts. Save still has best 516 / SPARKS 343 / v3. No white screen, no page errors.

Screenshots (before and after worker takeover):

![Mid-run on V1 before V2 is deployed: score 11, timer 0:00](update-ux-1.0.1/01a-mid-run-before-new-build.png)

![Mid-run after V2 worker installs and waits: score 25, timer 0:02, no bar, still playing](update-ux-1.0.1/01b-mid-run-v2-worker-waiting.png)

![Run ended cleanly on the game over card: score 516; update bar is not visible on this card](update-ux-1.0.1/01c-run-ended-cleanly.png)

![Back on Home: the existing update bar is visible](update-ux-1.0.1/01d-home-update-bar.png)

![After takeover: Home on V2 with best 516 and SPARKS 343](update-ux-1.0.1/01e-after-takeover-v2-home.png)

![After takeover: Settings shows Build e3d9f9d51d5ec285](update-ux-1.0.1/01f-after-takeover-v2-settings-build.png)

**Same-build path (the fix's automatic activation):** A page that already runs V2 while V1 worker still controls it (offline reload, then online reload to V2) automatically posts `SKIP_WAITING`. The V2 worker activates with only the V2 cache and the bar stays hidden; no extra reload or navigation occurs (load counter `3` after the two test reloads, then unchanged). No page errors. See check 2 and `02c-same-build-auto-takeover-home.png`.

---

## Check 2 — The update bar: when players see it and when they do not

**The bar is not dead code.** On `fix/offline-shell` a normal update still uses the bar exactly as before. The automatic `SKIP_WAITING` only handles a waiting worker whose build equals the page's build; in that state the bar was already suppressed and no reload runs.

### When a player sees the bar

- On **Home** (`screen-menu` shown, app state `menu`) when:
  - a waiting worker exists with a **different** build id from the page build,
  - no “name” hold is active (SAVE/SKIP name prompt is closed),
  - no “submit” hold is active (score POST is not in flight),
  - the player has not already tapped it, and
  - this waiting build was not stored as already shown after a manual reload of the old page (`neonDodge.updatePrompt.shownBuild`).
- Copy: **“Update ready. Tap to restart.”** in English; **“更新已就绪，点击重启。”** in Chinese. Measured in browser in both locales (`02b`, `05c`).
- On a normal update, after the tap the bar hides and disables, `SKIP_WAITING` is posted, and one reload happens after `controllerchange` at a safe point. If the player leaves Home after tapping, the reload waits until they return to Home.

### When a player does not see it

- **During any run** (`playing`, `paused`, `duel-run`, `duel-paused`, `quick`): held and hidden.
- **On screens other than Home** (Settings, campaign levels, intro, shop, collection, daily, leaderboard, achievements, etc.): hidden. Measured in Settings after V2 was waiting (`02a`).
- **On result cards** (`gameover`, `clear`, `fail`): the line's own `hidden` flag becomes `false` after name/score holds clear, but the element sits inside `#screen-menu`, which loses `.show` on result screens. Measured on the game over card: `barHiddenAttr = false`, **`barVisible = false`**. The player must go back to Home to see and tap it. This is pre-existing markup/placement, not changed by this fix, and it disagrees with the "menu/result" wording in the prompt code and unit tests.
- **While the SAVE/SKIP name prompt is open** (first score with a default/empty name) or **while a score POST is in flight**: held until it clears.
- **In the same-build case** (page already on the new build, old worker still active): automatic takeover, bar hidden, no reload.
- **Offline, or before any update check**: no bar. The app has no timer; see check 3.
- **After tapping**: hidden and disabled while waiting for worker activation / safe reload point.

### The choice, one line each

- Keep the bar and never auto-take over.
- Auto-take over and remove the bar.

### Recommendation

**Keep the bar and never auto-take over** for a new build. Keep only the fix's same-build worker activation (it does not reload the page and shows no bar).

Why: check 1 shows a run can finish with no reload or jump because the new worker waits. The bar gives the player a clear moment to restart. Auto-taking over a **different** build would either need a reload at a safe point or leave the old page running against a new worker; removing the bar also removes the player's control over when that happens. The current fix already matches this recommendation for normal updates.

Screenshots:

![Bar stays hidden while Settings is open and V2 waits](update-ux-1.0.1/02a-settings-bar-not-visible.png)

![Bar visible on Home with a different waiting build](update-ux-1.0.1/02b-home-bar-visible.png)

![Same-build catch-up: page stays on V2, no bar, no extra reload](update-ux-1.0.1/02c-same-build-auto-takeover-home.png)

---

## Check 3 — A player who never closes the tab for a week

**Result: PASS within the limits below.** The shell can take two updates in one open tab without closing it, and the leaderboard works after each takeover. The app does not poll on a timer; freshness depends on a foreground check (`visibilitychange`), page load/registration, or the browser's own update check.

What was tested (V1 → V2 → V3 in one tab, no close):

1. V1 Home active with only `nd-shell-c23f42b2168c91e0`. V2 is deployed. The tab stays visible and idle for 2.5 s: no installing/waiting worker, cache stays V1 only, bar hidden. **The app has no interval polling.**
2. A foreground `visibilitychange` runs `reg.update()`. V2 installs, the bar appears on Home, and a tap takes the tab to V2 (only V2 cache).
3. Leaderboard after takeover: opens, shows server row **“1 NOVA YOU 12,345”**, HTTP 200 `/api/scores?period=week&name=NOVA`, **`fromServiceWorker = false`** (the worker never intercepts `/api`), no offline note, no error card, no spinner. Page errors: none.
4. V3 is deployed while the tab stays open. Within 1.5 s, Chromium itself checked and installed V3 (server received `/sw.js` from V3; the app's `reg.update` was not called in this window). The bar appeared on Home. If the browser had not checked, the next foreground check does the same.
5. Tap takes the tab to V3 (`Build 183d84c82470bece`, only V3 cache). Leaderboard after the second takeover still shows `1 NOVA YOU 12,345`, direct network response, no offline note or error. No page errors across the run.

**Limit:** I did not wait seven real days. The code checks on `visibilitychange` while visible and online, plus registration/browser checks; there is no app timer. If a tab stays continuously visible and untouched and the browser itself does not run a check, the shell stays on its old build until a foreground change, reload, or browser check. It is never silently refreshed in place; the bar is how the player takes the new build. After takeover, leaderboard calls work through the new worker because `/api` is never cached or intercepted.

Screenshots:

![Leaderboard after V2 takeover on the same open tab](update-ux-1.0.1/03a-leaderboard-after-takeover.png)

![Leaderboard after second takeover (V3) on the same open tab](update-ux-1.0.1/03b-leaderboard-after-second-takeover.png)

---

## Check 4 — Two tabs open; one takes over, the other runs the old build

**Result: PASS for two 1.0.1 builds (V1 and V2, both save v3).** The old tab does not break, keeps working, and its save stays correct. It stays on the old build until it is reloaded, and its stale update bar still works.

Flow:

1. Tab A and Tab B both open on V1 Home, controlled by the V1 worker. V2 is deployed and Tab A checks for updates. V2 waits; **both** Home tabs show the update bar (`twoTabsBefore`: A true, B true).
2. Tab A taps its bar: Tab A reloads to V2, V2 worker is active (only V2 cache).
3. **Tab B does not reload:** load counter stays `1`, navigation count stays `1`, app state stays `menu`, no page errors, no console errors. Tab B is still the old V1 page (`Build c23f42b2168c91e0` in Settings) and still shows its update bar (`barVisible = true`, `barEnabled = true`).
4. Tab B (old build) opens Settings and turns Mute on. Save write result: **v3**, best **1500**, SPARKS **420**, `muted = true`; backup also **v3**, best 1500, SPARKS 420; both raw slots 2914 bytes. Tab B's old page keeps working.
5. Tab B taps its stale update bar (the worker it references is now active). It still reloads once into V2 (load counter `1 → 2`), lands on Home, V2 worker active with only the V2 cache. Save after that is still v3 / best 1500 / SPARKS 420 / `muted = true`. No page errors on either tab through the whole flow.

**Caveat:** V1 and V2 in this test are both 1.0.1 builds with save v3, so the old tab cannot downgrade the save shape. If the old tab is the previous 1.0.0 code (save v1), its write can still replace a v3 save with v1 and drop the 40 new-only fields, as the rollback report says. This fix does not change that.

Screenshots:

![Both tabs on Home with the update bar while V2 waits (Tab A)](update-ux-1.0.1/04a-two-tabs-before-takeover-a.png)

![Both tabs on Home with the update bar while V2 waits (Tab B)](update-ux-1.0.1/04b-two-tabs-before-takeover-b.png)

![Old Tab B still on V1 after Tab A took over: usable, bar still visible](update-ux-1.0.1/04c-old-tab-b-still-v1.png)

![Old Tab B Settings after its save write: Mute on](update-ux-1.0.1/04d-old-tab-b-settings-after-save-write.png)

![Old Tab B still shows Build c23f42b2168c91e0 after writing its save](update-ux-1.0.1/04e-old-tab-b-build-v1-after-save-write.png)

![Tab B after tapping its stale bar: Home on V2, best 1500 / SPARKS 420 kept, muted](update-ux-1.0.1/04f-old-tab-b-after-update.png)

---

## Check 5 — Save and settings survive a takeover

**Result: PASS.** Best score, SPARKS, Calm Play, Reduce Motion, sound and language all survived the V1 → V2 takeover reload.

Setup and changes (made through the real Settings UI on V1, except Reduce Motion which follows the OS/browser and was also present in the save):

| Item | Before takeover (V1) | After takeover (V2) |
| --- | --- | --- |
| Best score | 4,321 (Home and save) | 4,321 (Home and save) |
| SPARKS | 1,007 (Home and save) | 1,007 (Home and save) |
| Calm Play | on (`calmPlay = true`, `app.dataset.calmPlay = "true"`, checkbox on) | on (same) |
| Reduce Motion | on (`prefers-reduced-motion: reduce`, `data-reduce-motion = "true"`, saved `reduceMotion = true`) | on (same) |
| Sound | Mute on, SFX volume 35 (`muted = true`, `volSfx = 35`) | Mute on, SFX volume 35 (same) |
| Language | Chinese (`lang = "zh"`, `nd.lang = "zh"`, `html lang="zh-CN"`, settings “简体中文”) | Chinese (same) |
| Save version | 3 | 3 |
| Build | `Build c23f42b2168c91e0` | `版本 e3d9f9d51d5ec285` |

- The update bar appeared on Home in Chinese: **“更新已就绪，点击重启。”**
- After tapping, the page reloaded into V2; Settings showed Chinese copy, Calm Play on, Mute on, SFX 35, language 简体中文, and Reduce Motion still on.
- Save JSON stayed v3; all listed fields matched before and after. No page errors.

Note: Reduce Motion has no separate app toggle; it follows the device/browser setting (`prefers-reduced-motion`). The browser emulated Reduce Motion for the whole test, and the saved `reduceMotion` field stayed `true`.

Screenshots:

![Settings before takeover (V1): Chinese UI, Calm Play on, SFX 35, Mute on](update-ux-1.0.1/05a-settings-before-takeover-v1.png)

![Settings before takeover: build line c23f42b2168c91e0](update-ux-1.0.1/05b-settings-v1-build-line.png)

![Home before takeover: Chinese update bar](update-ux-1.0.1/05c-home-zh-update-bar.png)

![Home after takeover: V2, best 4,321 and SPARKS 1,007 kept](update-ux-1.0.1/05d-home-zh-after-takeover-v2.png)

![Settings after takeover: same Calm Play, Mute, SFX 35 and Chinese language](update-ux-1.0.1/05e-settings-after-takeover-v2.png)

![Settings after takeover: build line e3d9f9d51d5ec285](update-ux-1.0.1/05f-settings-v2-build-line.png)

---

## Player-facing note for the rollback save loss

Shortest honest line, no fix promised:

**English:** If the game rolls back to an older version, newer progress and settings may be lost: Steady field, season, Calm Play, text size, and volumes.

**中文：** 如果游戏回退到旧版本，较新的进度和设置可能会丢失：稳定场地、赛季、平静模式、字号和音量。

---

## Gates on `fix/offline-shell`

```bash
NODE_OPTIONS=--max-old-space-size=4096 npx vitest run --maxWorkers=4 --testTimeout=15000
npm run build
```

- Vitest: **PASS** — 111 files, 1279 tests passed, 0 failed.
- `npm run build`: **PASS** — exit 0, production build succeeded.
- No app source changed; only `docs/UPDATE-UX-1.0.1.md` and `docs/update-ux-1.0.1/` are added.
- No merge to `main` or any other branch, no deploy, production untouched. `test/rollback-hotfix` remains unmerged.
