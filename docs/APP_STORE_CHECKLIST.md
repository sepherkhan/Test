# NEON DODGE — App Store checklist

Use this before submitting the Capacitor/iOS wrapper to App Store Connect.

## 1. Before shipping: remove test-only tools

- [ ] `npm run build` (site release) sets `VITE_DEV_TOOLS=0` by default, and `npm run build:app`
  and `npm run cap:sync` set it too (also in `.env.capacitor`). This turns off and drops the hidden
  DEV panel, every cheat code and DEV backup tools. DEV tools stay ON only for `npm run dev` and
  opt-in test builds (`npm run build:dev` or `VITE_DEV_TOOLS=1 npm run build`). Do not edit
  `src/config/flags.ts`; do not ship with the panel ON.
- [ ] `DEBUG_URL_HOOKS_ENABLED` is already dev-only (`DEV_TOOLS_ENABLED && import.meta.env.DEV`) and
  is false in production builds. Confirm the production bundle does not expose `window.__neonDodge`
  or `?debug`.
- [ ] Run `npm run release:check`. It builds the app release with `VITE_DEV_TOOLS=0` and fails if
  the build was made with DEV tools ON, or if `dist/` contains `__neonDodge`, `dev-panel`, a cheat
  code string or an unfilled placeholder (`{{CONTACT_EMAIL}}`, `{{GOVERNING_LAW}}`, `[support email]`).
- [ ] Check the `VITE_DEV_TOOLS=0` build output has no `console.log`, no source maps (`sourcemap:
  false`), and no DEV panel/cheat strings.
- [ ] Confirm no test score was left on the live leaderboard.
- [ ] Fill `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json` (one place). Empty values render calm fallbacks (Support page link, dropped governing-law sentence), and `npm run release:check` fails until they are filled. The Help text in `index.html` points to the Support page and has no placeholder.

## 2. App icon and launch assets

- [ ] App icon: `public/icons/icon-1024.png` — 1024 × 1024, RGB, no transparency, no rounded
  corners baked in (iOS applies the mask). Rebuild with `npm run icons`.
- [ ] `public/apple-touch-icon.png` — 180 × 180.
- [ ] `public/manifest.webmanifest` icons: 192 × 192, 512 × 512, 1024 × 1024.
- [ ] Launch screens: `public/splash/apple-splash-1170x2532.png`, `1290x2796.png`,
  `2048x2732.png`, linked from `index.html` with `apple-touch-startup-image`.
- [ ] `index.html` meta: `theme-color #03040e`, `apple-mobile-web-app-capable`,
  `apple-mobile-web-app-status-bar-style black-translucent`, `apple-mobile-web-app-title Neon Dodge`.

## 3. Screenshots for App Store Connect

Current Apple device sizes (portrait). The App Store build is iPhone only and portrait only, so
App Store Connect needs only the iPhone sizes. An iPad portrait lock needs `UIRequiresFullScreen`,
which iPadOS 26 ignores, so Apple can reject an iPad build that stays portrait. Generate fresh
screenshots from the wrapped app, no simulator chrome, and show real gameplay (menu, campaign,
Quick Match, leaderboard, shop/loot).

- iPhone 6.9" (primary): 1320 × 2868 or 1290 × 2796 px
- iPhone 6.5": 1284 × 2778 or 1242 × 2688 px
- iPad sizes (not needed for the iPhone-only app; kept for a future iPad build): iPad 13"
  2064 × 2752 or 2048 × 2732 px; iPad 11" 1668 × 2420 or 1640 × 2360 px

Keep at least 3–5 screenshots per size. Show the orb, hazards, HUD and the 100-level campaign.

## 4. Loot boxes: what to say

- Loot boxes open with **Sparks**, a free in-game soft currency earned only by playing.
- Sparks cannot be bought with real money, cannot be cashed out and have no monetary value.
- There are **no paid loot boxes, no in-app purchases and no paid currency** in NEON DODGE.
- Odds are fixed and visible in the game: the crate sheet shows odds before an open, and the crate picker has a Crate odds row that opens the odds sheet.
- Say this in the privacy/notes field and in the review notes, and point to the Terms page.

## 5. Age rating

- Complete Apple's current age-rating questionnaire in App Store Connect.
- NEON DODGE has bright neon flashing, fast dodging and collisions, but no blood, no realistic
  violence, no chat and no purchases. The rating is **13+** because typed leaderboard names are
  shared content and crates are chance-based, with **Contests** answered **Frequent**. Mark
  **user-generated content** and **chance-based activities** on the questionnaire; use a higher
  rating if you also mark "Infrequent/Mild Cartoon or Fantasy Violence" or flashing-light warnings.
- Fill in "Made for Kids" / parental information honestly: the app has no ads, no tracking and no
  accounts.

## 6. Privacy and review notes

- [ ] Privacy Policy URL: the live site's `/privacy.html` (or move it to a real domain by editing
  `PRIVACY_POLICY_URL` and `TERMS_URL` in `src/config/appLinks.ts`).
- [ ] Terms & Children note URL: `/terms.html`.
- [ ] App Privacy: declare every field from the privacy page: nickname, score, mode, time played,
  match data (match ID, race seed, race progress and score, match result, race time), random
  Quick Match player ID (also sent to the server), reported nickname, mode and day (REPORT), and
  IP address for rate limiting. No accounts, no ads, no third-party trackers, no analytics, no
  data sold.
- [ ] Review notes: explain Quick Match sends a random player ID, REPORT sends name, mode and day
  to the server, and BLOCK hides names locally.
- [ ] Support URL: the store page support contact used in the policy pages.
- [ ] ATS: if the wrapper points at the Worker API on another origin, set the API base URL
  (`VITE_API_BASE_URL` at build time or `window.__NEON_DODGE_API_BASE__` at runtime) and use HTTPS.

## 7. Final smoke test on a device

- [ ] Start a run, die, save a score; check the leaderboard rank.
- [ ] Play Quick Match, report and block an opponent; the name hides after blocking.
- [ ] Open Settings → PRIVACY POLICY / TERMS & CHILDREN / BLOCKED PLAYERS.
- [ ] Toggle SOUND, BALL SPEED, CONTROLS, HAPTICS (no errors on iPhone Safari).
- [ ] Turn the iPhone and check that the app stays in portrait (the app is iPhone only and
  portrait only because an iPad portrait lock needs `UIRequiresFullScreen`, which iPadOS 26
  ignores, so Apple can reject the build), with the safe areas and launch screen right.
