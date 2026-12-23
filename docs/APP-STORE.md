# NEON DODGE — iOS App Store guide

NEON DODGE ships as a Capacitor iOS wrapper around the built web game. The wrapper is in `ios/`
(Xcode project generated with Swift Package Manager) and reads `capacitor.config.ts`.

**Important:** building, code-signing and uploading the iOS app needs a Mac with Xcode and a paid
Apple Developer Program account. This cannot be done from the cloud. The cloud repo can only
prepare the scaffold, web build, icons and docs.

## Wrapper design

- **Bundled web build, not `server.url`.** `webDir` is `dist`, built with
  `npm run build:app` (`vite build --mode capacitor`). Capacitor documents `server.url` as "not
  intended for use in production", and a bundled app starts offline (the game works offline with
  the local board, and the menu stays usable without a network).
- `.env.capacitor` sets `VITE_API_BASE_URL=https://neon-dodge-2xp8rz.freebuff.site`, so the
  leaderboard, Quick Match and REPORT calls go to the live HTTPS Worker from the Capacitor origin
  (`capacitor://localhost` on iOS, `http://localhost` for local Android/testing).
- The Worker already sends CORS headers for all `/api/*` routes and answers `OPTIONS` with 204.
  The default `access-control-allow-origin: *` covers `capacitor://localhost` and
  `http://localhost`. If you set `CORS_ORIGINS` on the Worker, include both origins, for example:
  `CORS_ORIGINS=https://neon-dodge-2xp8rz.freebuff.site,capacitor://localhost,http://localhost`
- `@capacitor/haptics` is included in `package.json` and in the iOS `Package.swift`
  (`CapacitorHaptics`). `src/haptics.ts` uses the native plugin on a native platform and does
  nothing on the web (iOS Safari has no Vibration API).
- App id: `com.rigbyplayz.neondodge`. App name: `NEON DODGE`. iOS deployment target: 16.0.
- **iPhone only, portrait only.** The App Store build sets `TARGETED_DEVICE_FAMILY = 1` and
  portrait only. An iPad portrait lock needs `UIRequiresFullScreen`, which iPadOS 26 and later
  ignore, so Apple can reject an iPad build that stays portrait. See
  [WRAPPER-FIRST-RUN-1.0.1.md](WRAPPER-FIRST-RUN-1.0.1.md).
- Native icon: `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` (1024×1024,
  copied from `public/icons/icon-1024.png`). Native launch images:
  `ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732*.png` (copied from
  `public/splash/apple-splash-2732x2732.png`). `LaunchScreen.storyboard` uses the dark
  `#03040e` background. `Info.plist` forces dark UI (`UIUserInterfaceStyle = Dark`) so the status
  bar text is light.
- Safe areas: `index.html` uses `viewport-fit=cover`, CSS uses `env(safe-area-inset-*)`, and
  `capacitor.config.ts` sets `ios.contentInset = 'never'` so the WebView goes edge to edge
  without a second inset.
- If you want instant web updates without App Store review later, `server.url` pointing at
  `https://neon-dodge-2xp8rz.freebuff.site` is possible, but it is a remote-content wrapper, can
  fail offline and is not the default here.

## One-time setup on a Mac

1. Install **Xcode** from the Mac App Store (current Xcode with iOS 16+ SDK; Capacitor 9 needs
   Swift 5.9+ / Xcode 16+), open it once, accept the licence and install iOS platform support.
2. Sign in with RIGBY's Apple ID in Xcode → Settings → Accounts. Enrol RIGBY PLAYZ in the Apple
   Developer Program (paid) if not already done.
3. Install **Node.js 24+** (`node --version` must be 24 or newer for Capacitor 9).
4. Clone the repo and check out the branch (or `main` after merge):

   ```bash
   git clone https://github.com/sepherkhan/Test.git
   cd Test
   git checkout main
   npm ci
   ```

5. Build the app web assets and sync Capacitor:

   ```bash
   npm run cap:sync
   ```

   This runs `tsc --noEmit`, builds `dist/` in `capacitor` mode (API base =
   `https://neon-dodge-2xp8rz.freebuff.site`), copies `dist/` to `ios/App/App/public`, writes the
   iOS `capacitor.config.json`, and resolves `@capacitor/haptics` in `ios/App/CapApp-SPM`.

6. Open the Xcode project:

   ```bash
   npm run cap:open
   ```

7. In Xcode select the **App** project → target **App** → **Signing & Capabilities**:
   - tick **Automatically manage signing**;
   - set **Team** to RIGBY PLAYZ's team;
   - confirm **Bundle Identifier** is `com.rigbyplayz.neondodge`;
   - set **Version** (`MARKETING_VERSION`) and **Build** (`CURRENT_PROJECT_VERSION`), e.g. 1.0 and 1.

   If the bundle id is not registered yet, Xcode can register it, or add it in App Store Connect
   → Certificates, Identifiers & Profiles → Identifiers.

## Build, TestFlight and App Store upload

1. Connect an iPhone, trust the Mac, and select the device in Xcode. Press **Run** (⌘R) to
   test on the device.
2. For a release build: select **Any iOS Device (arm64)** as the destination, then
   **Product → Archive**.
3. When Organizer opens, select the archive → **Distribute App → App Store Connect → Upload**.
   Keep the default options (strip Swift symbols, upload symbols, manage version/build number).
4. Wait for Apple to process the build. Open App Store Connect → your app → **TestFlight** →
   add the build to an internal or external group and install it with the TestFlight app.
5. After device testing, create a version in App Store Connect, attach the build and submit for
   review. The first build needs **Export Compliance**: the app only uses standard HTTPS, so
   `ITSAppUsesNonExemptEncryption = false` is already set in `Info.plist`.
6. For every web change: run `npm run cap:sync` on the Mac, bump the build number in Xcode, archive
   and upload again.

## Worker cron trigger (Cloudflare dashboard)

The deploy manifest (`hosting/manifest.json`) cannot declare cron triggers: the Sites manifest
schema does not accept a `triggers` field. `hosting/wrangler.toml` declares the schedule in
`[triggers] crons = ["*/10 * * * *"]` with a comment (every 10 minutes). For the Sites deploy,
also attach the same trigger to the Worker in the Cloudflare dashboard (one-time per
Worker/environment):

1. Open the Cloudflare dashboard → **Workers & Pages** and select the NEON DODGE Worker (the one
   with the `DB` D1 binding that serves `https://neon-dodge-2xp8rz.freebuff.site`).
2. Open **Settings → Triggers** (in some dashboard versions called **Trigger Events**) →
   **Cron Triggers → Add Cron Trigger**.
3. Enter `*/10 * * * *` (every 10 minutes) and save.
4. Confirm the schedule now appears under Cron Triggers. The `scheduled()` handler in
   `hosting/worker.js` then runs the cleanup every 10 minutes: it drops stale queue rows,
   abandons timed-out ready matches, finalizes racing matches, deletes matches/results older
   than 24 h, scores and run tickets older than 180 days, leaderboard reports older than 90 days
   and IP rate-limit rows older than 7 days.

If the Worker is moved or a new Worker is created, attach the same trigger again. Check the
Worker logs or the `scheduled()` result if cleanup does not run.

## App Store Connect fields to fill

- **New App:** platform iOS, name `NEON DODGE`, primary language English, bundle ID
  `com.rigbyplayz.neondodge`, SKU e.g. `NEONDODGE001`.
- **App Information:**
  - Subtitle: e.g. `Neon arcade survival game`
  - Primary category: Games → Arcade (secondary: Games → Action, optional)
  - Age rating: complete Apple's questionnaire. The rating is **13+** because typed leaderboard
    names are shared content and crates are chance-based, with **Contests** answered **Frequent**.
    Mark **user-generated content** and **chance-based activities** on the questionnaire. Use a
    higher rating if you also mark cartoon/fantasy violence or flashing lights.
  - Content rights: does not contain third-party content.
  - Privacy Policy URL: `https://neon-dodge-2xp8rz.freebuff.site/privacy.html` (Terms:
    `https://neon-dodge-2xp8rz.freebuff.site/terms.html`). If the pages move to a real domain,
    update `PRIVACY_POLICY_URL` and `TERMS_URL` in `src/config/appLinks.ts` and rebuild with
    `npm run cap:sync`; then update the URL here too.
- **Pricing and Availability:** Free. No in-app purchases and no subscriptions. Loot boxes use
  **Sparks**, a free soft currency earned only by playing; there is no paid currency and no
  real-money loot box.
- **App Privacy:** declare truthfully. The game has no accounts, no ads, no analytics and no
  third-party trackers. Data sent when a player uses the shared leaderboard, Quick Match or
  REPORT: nickname, score, mode and time played (leaderboard); match ID, race seed, race
  progress and score, match result and race time (match data); the random Quick Match player ID;
  reported nickname, mode and day (REPORT); and IP address for rate limiting. The random player
  ID is sent to the server for Quick Match. Mark data as **not used to track** the user.
- **App Review Information:** contact name/email/phone; notes: no login needed; Quick Match uses
  a random player id; BLOCK hides names locally; REPORT sends name, mode and day to the server;
  loot boxes use only free Sparks; all gameplay works offline. No demo account is needed.
- **Version information:** description (mention INFINITE, 100-level CAMPAIGN, QUICK MATCH,
  DUEL A FRIEND, 410 collectible skins, 16 achievements, free Sparks loot boxes), keywords
  (neon, arcade, dodge, survival, leaderboard, 1v1, skins), support URL and marketing URL.
- **Screenshots:** upload iPhone sizes only (portrait, no simulator chrome): iPhone 6.9"
  1320×2868 or 1290×2796; iPhone 6.5" 1284×2778 or 1242×2688. The app is iPhone only and
  portrait only, so iPad screenshots are not required. Show the menu, gameplay, campaign, Quick Match,
  leaderboard and loot box.

## What to test on a device

- **Launch:** native icon shows on the home screen; the launch screen is dark with the orb art;
  no white flash; status bar text is readable; safe areas clear the notch / Dynamic Island,
  rounded corners and the home indicator on iPhone, in portrait only. The app is iPhone only and
  portrait only because an iPad portrait lock needs `UIRequiresFullScreen`, which iPadOS 26 ignores, so Apple can reject the build.
- **Gameplay:** touch drag and pads, pause/resume, game over, restart; sound on/off and volume;
  ball speed and controls; screen shake and reduce motion.
- **Haptics:** toggle HAPTICS in Settings; hits / smash / game over tap the Taptic Engine on
  iPhone. The switch is disabled only when no plugin is available (browser).
- **Backend:** save a name and score; leaderboard loads and submits; create a Quick Match race
  (two testers or a second device) and complete it; if these fail, check the Worker is live at
  `https://neon-dodge-2xp8rz.freebuff.site`, check `CORS_ORIGINS` includes
  `capacitor://localhost` (or leave it default `*`), and rebuild with `npm run cap:sync`.
- **Moderation and legal:** REPORT and BLOCK on a leaderboard row and on a Quick Match result;
  blocked name hides; Settings → BLOCKED PLAYERS → UNBLOCK; PRIVACY POLICY and TERMS &
  CHILDREN links open the pages; RESET PROGRESS works.
- **Legal rows on iPhone (check before submit):** inside the iOS build, tap Settings → legal
  rows Terms of Use, Privacy Policy, and Support on an iPhone. Each row must open its live
  page at `https://neon-dodge-2xp8rz.freebuff.site` in the system browser.
- **Offline:** turn on Airplane mode and launch; the bundled game still opens, the board shows
  OFFLINE and local scores still save. Turn networking back on and confirm the board reconnects.
- **Background/foreground:** pause audio when backgrounded and resume correctly; no stuck input
  after returning.

## Pre-ship checklist (RIGBY's later word)

- [ ] `npm run build` (site) and `npm run build:app` / `npm run cap:sync` (iOS) set
      `VITE_DEV_TOOLS=0`, so all release builds hide and drop the hidden DEV panel, cheat codes
      and DEV backup tools. DEV tools stay ON only for `npm run dev` and opt-in test builds
      (`npm run build:dev` or `VITE_DEV_TOOLS=1 npm run build`). Do not edit `src/config/flags.ts`.
      The `?debug` URL hook is already dev-only and is not in production builds.
- [ ] Run `npm run release:check` (builds the app release and scans `dist/`). It fails if the
      output has `__neonDodge`, `dev-panel`, a cheat code string or an unfilled placeholder
      (`{{CONTACT_EMAIL}}`, `{{GOVERNING_LAW}}`, `[support email]`).
- [ ] Privacy Policy and Terms pages are live and linked from Settings; update
      `src/config/appLinks.ts` if the domain changes.
- [ ] Replace `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `legal-tokens.json` (one place),
      then build. While a value is empty, privacy/terms show a calm Support link and the Support
      page says "the contact address on this page"; the governing-law sentence is dropped.
      `npm run release:check` fails until both are filled. The Help text (`index.html`) points to
      the Support page and has no placeholder.
- [ ] App Privacy answers match the live privacy page.
- [ ] Worker cron trigger `*/10 * * * *` is declared in `hosting/wrangler.toml` and attached in the Cloudflare dashboard.
- [ ] Age rating questionnaire completed (13+ as above; user-generated content, chance-based activities and Contests answered Frequent marked).
- [ ] Current iPhone screenshots uploaded for every required size (the app is iPhone only).
- [ ] App icon has no transparency (1024×1024), launch screen checked, version/build bumped.
- [ ] TestFlight build tested on a real iPhone with the checklist above.
- [ ] Loot-box wording says clearly: free Sparks only, no real-money purchases. Odds are visible in the game: the crate sheet shows odds before an open, and the crate picker has a Crate odds row that opens the odds sheet.
- [ ] No test scores left on the live leaderboard; Worker CORS/live API checked.
- [ ] If the Worker host ever changes, update `.env.capacitor` and rerun `npm run cap:sync`.
