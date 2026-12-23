# NEON DODGE — App Store package

This folder has the App Store deliverables that are ready to use:

- `listing.md` — name, subtitle, description, keywords and privacy summary.
- `screenshots-final/` — the screenshot set: 20 real-game PNGs, 10 for iPhone 6.9-inch (1320 × 2868) and 10 for iPad 13-inch (2048 × 2732), plus `README.md` and `SHOT-LIST.md`. The App Store build is iPhone only and portrait only, so upload only the 10 phone PNGs for this release; the 10 iPad PNGs stay for a future iPad build (an iPad portrait lock needs `UIRequiresFullScreen`, which iPadOS 26 ignores, so Apple can reject the build). The 20 PNGs come from build `79a9f3519611f9c8a97a94cb0eb9b5d7666fdcc7` (short `79a9f35`). The current release head and gate results are in `docs/RELEASE-GATE-1.0.1.md`.
- App icon source: `public/icons/icon-1024.png`, plus `icon-180.png`, `icon-167.png`, `icon-152.png` and `icon-120.png`.
- Launch art: `public/splash/apple-splash-*.png`, with `apple-touch-startup-image` media queries in `index.html`.
- Native copies: `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` and `ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732*.png`.

The owner must do the following on their own Apple account and Mac. Building, signing and uploading need Xcode and a paid Apple Developer Program account.

## 1. Prepare the legal pages and release build

1. Replace `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}` in `legal-tokens.json` (one place), then build. While a value is empty, the pages show a calm Support page link for the contact and drop the governing-law sentence. The Help text points to the Support page and has no placeholder.
2. Build the release with `npm run build:app` or `npm run cap:sync`. Both set `VITE_DEV_TOOLS=0` (also in `.env.capacitor`), which turns off and drops the hidden DEV panel, cheat codes and DEV backup tools. The site build (`npm run build`) also sets `VITE_DEV_TOOLS=0` by default; only `npm run dev` and `npm run build:dev` keep DEV tools ON. Run `npm run release:check` to confirm the release output has no `__neonDodge`, `dev-panel`, cheat code strings or unfilled placeholders.
3. On a Mac with Xcode 16 or newer and Node.js 24 or newer, run:

   ```bash
   npm ci
   npm run cap:sync
   npm run cap:open
   ```

4. In Xcode, select the **App** target → **Signing & Capabilities**. Enable **Automatically manage signing**, choose the RIGBY PLAYZ team, and confirm the bundle identifier is `com.rigbyplayz.neondodge`. Set the version and build number.

## 2. Create the app on the owner's Apple account

1. Sign in at [App Store Connect](https://appstoreconnect.apple.com/) with the owner's Apple ID. Accept the Apple Developer Program and App Store Connect agreements.
2. Open **Apps → + → New App**. Choose iOS, name `NEON DODGE`, primary language English, bundle ID `com.rigbyplayz.neondodge`, and an SKU such as `NEONDODGE001`.
3. Open **App Information**:
   - Subtitle: `Neon arcade survival game`
   - Primary category: Games → Arcade
   - Age rating: complete Apple's questionnaire. The rating is **13+** because typed leaderboard names are shared content and crates are chance-based, with Contests answered Frequent. Mark user-generated content and chance-based activities on the questionnaire; use a higher rating if you also mark flashing lights or mild cartoon/fantasy action.
   - Content rights: the app does not contain third-party content.
   - Privacy Policy URL: `https://neon-dodge-2xp8rz.freebuff.site/privacy.html`
   - Terms URL: `https://neon-dodge-2xp8rz.freebuff.site/terms.html`
4. Open **Pricing and Availability**: choose Free. There are no in-app purchases and no subscriptions.
5. Open **App Privacy** and answer truthfully:
   - No accounts, no ads, no analytics, no third-party trackers and no data sold.
   - Do not mark any data as used to track the user.
   - Declare the optional online data described in `listing.md` and `public/privacy.html`: nickname, score, mode, time played, match data, random Quick Match player ID, reported nickname, mode and day (REPORT), and IP address for rate limiting.
6. Add the privacy policy URL and a support URL or support contact. Use the same contact details as `CONTACT_EMAIL` in `legal-tokens.json`.

## 3. Upload the build

1. In Xcode, connect a real iPhone and press **Run** (⌘R) to test the release build (the App Store build is iPhone only and portrait only).
2. Select **Any iOS Device (arm64)** and choose **Product → Archive**.
3. In Organizer, select the archive → **Distribute App → App Store Connect → Upload**. Keep the default options and upload.
4. In App Store Connect, open the app → **TestFlight**. Add the processed build to an internal group and test it on a real iPhone.

## 4. Fill the version page

1. Copy the name, subtitle, description, keywords and privacy summary from `store/listing.md`.
2. Upload the screenshots from `store/screenshots-final/` only (no other folder or file):
   - iPhone 6.9-inch (1320 × 2868): `slot-01-phone.png` to `slot-10-phone.png` — upload these 10 files.
   - iPad 13-inch (2048 × 2732): `slot-01-ipad.png` to `slot-10-ipad.png` — not uploaded for the iPhone-only app; kept for a future iPad build.
   - See `store/screenshots-final/README.md` for the 10-slot list and `store/screenshots-final/SHOT-LIST.md` for the full map. Do not upload any file outside `store/screenshots-final/`.
3. In **App Review Information**, write:
   - No login or demo account is needed.
   - The game works offline.
   - Quick Match uses and sends a random player ID.
   - REPORT sends name, mode and day to the server; BLOCK hides names locally and keeps the shared board moderated.
   - Loot boxes use only free SPARKS. There are no real-money purchases.
4. Attach the build, save the version, and submit it for review.

## 5. Regenerate assets when the game changes

- Icons and launch images: `npm run icons`. This rewrites `public/icons/`, `public/apple-touch-icon.png` and `public/splash/`. Copy the 1024 icon to `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`, and copy `public/splash/apple-splash-2732x2732.png` to the three files in `ios/App/App/Assets.xcassets/Splash.imageset/`.
- Store screenshots: `store/screenshots-final/` holds the 20 PNGs from build `79a9f3519611f9c8a97a94cb0eb9b5d7666fdcc7` (short `79a9f35`). Upload the phone screenshots only for this iPhone-only build. Keep the iPad screenshots for a later build that adds iPad. Run `node scripts/capture-store-slots.mjs --out store/screenshots-final` from the release build to capture all 10 slots (20 PNGs). Then update the build hash in `store/screenshots-final/README.md` and `SHOT-LIST.md`, update the byte sizes and SHA-256 values in `docs/store-screenshots-upload-1.0.1.md`, and run `npm run store:shots:check`. Do not create or write to `store/screenshots/`.
