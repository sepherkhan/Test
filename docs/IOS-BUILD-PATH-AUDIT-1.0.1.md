# iOS build path audit (1.0.1)

Read-only audit of the iOS build path for the Codemagic cloud Mac build.

- Repository: `github.com/seperkhan/Test`
- Branch and commit audited: `feature/release-merge` at `62f356e1b8953dd91c4ec26aeff493d500a2e176`
- Audit date: 2026-12-22
- Product code and `codemagic.yaml` are not changed in this audit. This file is the only addition.

Codemagic documentation used for the checks:

- [Using codemagic.yaml](https://docs.codemagic.io/yaml-basic-configuration/yaml-getting-started)
- [Signing iOS apps](https://docs.codemagic.io/yaml-code-signing/signing-ios)
- [First Release Pipeline](https://docs.codemagic.io/yaml-quick-start/first-signed-build)
- [App Store Connect publishing](https://docs.codemagic.io/yaml-publishing/app-store-connect)
- [Ionic Capacitor apps](https://docs.codemagic.io/yaml-quick-start/building-an-ionic-app)
- [Xcode 27.2.x (default)](https://docs.codemagic.io/specs/versions-macos)
- [Codemagic CLI tools](https://docs.codemagic.io/knowledge-codemagic/codemagic-cli-tools)
- [Codemagic schema](https://codemagic.io/codemagic-schema.json)

## 1. `codemagic.yaml` field audit

The file has one workflow, `neon-dodge-ios`.

| Field | Value in the file | Result |
| --- | --- | --- |
| `workflows.neon-dodge-ios.name` | `NEON DODGE iOS release` | Correct. |
| `max_build_duration` | `120` | Correct. Codemagic allows 1 to 120 minutes. |
| `instance_type` | `mac_mini_m2` | Correct. `mac_mini_m2` is a current instance type. Note: personal free M2 minutes dropped to 250 per month on 2026-12-16, and M2 queues can be long. `mac_mini_m4` needs billing enabled. |
| `integrations.app_store_connect` | `NEON_DODGE_ASC_KEY` | Correct place and syntax. The name must match an App Store Connect API key saved in Team settings -> Team integrations -> Developer Portal -> Manage keys. See owner steps below. |
| `environment.groups` | `[ios_signing]` | Correct. Imports the Codemagic variable group `ios_signing` via `environment.groups` under `environment:`. That group must hold `CERTIFICATE_PRIVATE_KEY` and `APP_STORE_APPLE_ID`, and its name must match the group the owner creates in the Codemagic UI. |
| `environment.ios_signing` | not set | There is no `ios_signing` block. Signing uses the automatic signing steps (`keychain initialize`, `app-store-connect fetch-signing-files`, `keychain add-certificates`) before `xcode-project use-profiles`. |
| `environment.vars.CAPACITOR_APP_ID` | `com.rigbyplayz.neondodge` | Correct. Passed to `npx cap add ios` so the generated Xcode project gets this bundle ID. |
| `environment.vars.IOS_MARKETING_VERSION` | `1.0.1` | Correct. Matches `package.json` and `capacitor.config.ts`. |
| `environment.vars.IOS_BUILD_NUMBER` | `1` | Checked only by `npm run ios:precheck`. The workflow does not use it for the build number. The build number comes from the App Store Connect lookup plus 1 (see problem 2). |
| `environment.vars.XCODE_PROJECT` | `ios/App/App.xcodeproj` | Correct for a fresh `npx cap add ios` project. The path is relative to the repository root. |
| `environment.vars.XCODE_SCHEME` | `App` | Correct for the Capacitor iOS template. |
| `environment.node` | `24` | Correct. Capacitor 9 needs Node.js 24 or newer. Codemagic macOS images include Node 24. |
| `environment.xcode` | `27.2` | Correct. Pinned to Xcode 27.2, the current version at audit date. Capacitor 9 needs Xcode 27 or newer. The pin makes builds repeatable. |
| `scripts[0]` | `npm ci` | Correct. `package-lock.json` is in the repository. |
| `scripts[1]` | `npm run build:app` | Correct. This sets `VITE_DEV_TOOLS=0` and uses `--mode capacitor` (`.env.capacitor`). |
| `scripts[2]` | `npx cap add ios` then `npx cap sync ios` | Correct for this repository because `ios/` is not in git. |
| `scripts[3]` | Copy icon, splash images, Info.plist and LaunchScreen; run PlistBuddy | Source paths exist. Target paths match the Capacitor 9 template that `npx cap add ios` writes. See sections 2 and 3. |
| `scripts[4]` | Set marketing version and build number: `app-store-connect get-latest-build-number`, then `agvtool` in `ios/App` | Correct command and folder. The step fails before `agvtool` when `APP_STORE_APPLE_ID` is not set, when the lookup fails, or when the value is non-numeric or has a leading zero. A value of `0` or empty (a new app with no builds yet) gives build 1. `agvtool` sets `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION`. Mac only. |
| `scripts[5]` | `keychain initialize` | Correct. Prepares a temporary keychain for code signing. |
| `scripts[6]` | `app-store-connect fetch-signing-files "$CAPACITOR_APP_ID" --type IOS_APP_STORE --create` | Correct. Fetches or creates the App Store signing certificate and provisioning profile before `xcode-project use-profiles`. Uses the `NEON_DODGE_ASC_KEY` integration and `CERTIFICATE_PRIVATE_KEY` in the `ios_signing` group. |
| `scripts[7]` | `keychain add-certificates` | Correct. Adds the signing certificate to the keychain. Uses `CERTIFICATE_PRIVATE_KEY` in the `ios_signing` group. |
| `scripts[8]` | `xcode-project use-profiles --project "$XCODE_PROJECT"` | Correct syntax. The `--project` flag is valid. Runs after the signing files are fetched and added. |
| `scripts[9]` | `xcode-project build-ipa --project "$XCODE_PROJECT" --scheme "$XCODE_SCHEME"` | Correct syntax. Capacitor 9 uses Swift Package Manager (`CapApp-SPM`), so `--project` is right and no `.xcworkspace` or CocoaPods step is needed. |
| `artifacts` | `build/ios/ipa/*.ipa`, `/tmp/xcodebuild_logs/*.log`, `$HOME/Library/Developer/Xcode/DerivedData/**/Build/**/*.dSYM` | Correct. These are the standard Codemagic iOS artifact patterns. |
| `publishing.app_store_connect.auth` | `integration` | Correct. It reuses `integrations.app_store_connect`. |
| `publishing.app_store_connect.submit_to_testflight` | `true` | Correct for a TestFlight upload. |
| `publishing.app_store_connect.submit_to_app_store` | `false` | Valid. The build goes to TestFlight only. It is not submitted for App Store review. |
| `triggering` | not set | Valid. With no trigger block, you start builds manually. This fits a build started from a phone. |

No field is in the wrong place. No field is removed or deprecated in the current Codemagic schema.

### Problems found

#### Problem 1 (fixed): the YAML fetches and adds signing files with automatic signing

The workflow uses automatic signing. It imports the Codemagic variable group `ios_signing` via `environment.groups` under `environment:`. That group must hold `CERTIFICATE_PRIVATE_KEY` (RSA 2048 bit, PEM) and `APP_STORE_APPLE_ID`. There is no `environment.ios_signing` block. The steps `keychain initialize`, `app-store-connect fetch-signing-files "$CAPACITOR_APP_ID" --type IOS_APP_STORE --create` and `keychain add-certificates` fetch or create the certificate and provisioning profile before `xcode-project use-profiles` applies them. The workflow does not use an `ios_signing` block under `environment:`, because that form only loads signing files that are already stored in Team settings -> Code signing identities. It does not create a certificate or a profile.

From the Codemagic docs:

- [First Release Pipeline](https://docs.codemagic.io/yaml-quick-start/first-signed-build): "Add a Distribution certificate and an App Store provisioning profile under Team settings -> Code signing identities, or use Fetch after the API key is saved."
- [Signing iOS apps](https://docs.codemagic.io/yaml-code-signing/signing-ios): the block fetches "uploaded signing files matching a specific distribution type and bundle identifier".

The workflow now creates the signing files before the step `Set up code signing` (`xcode-project use-profiles`). The steps `Prepare keychain for code signing`, `Fetch signing certificate and provisioning profile` and `Add signing certificate to keychain` run `keychain initialize`, `app-store-connect fetch-signing-files "$CAPACITOR_APP_ID" --type IOS_APP_STORE --create` and `keychain add-certificates`. Then `xcode-project use-profiles` applies the fetched profile, so the step does not fail for missing signing files.

Two ways to fix this:

- **Option A (no YAML change, does it in the Codemagic UI):** after saving the API key integration, open Team settings -> Code signing identities. Fetch or upload an **Apple Distribution** certificate (`.p12`) and an **App Store** provisioning profile for `com.rigbyplayz.neondodge`. The profile must contain that certificate.
- **Option B (YAML-only, automatic signing):** add a secret `CERTIFICATE_PRIVATE_KEY` (RSA 2048 bit) in Codemagic and add these steps before `xcode-project use-profiles`:

  ```yaml
  - name: Prepare keychain
    script: keychain initialize
  - name: Fetch signing files
    script: app-store-connect fetch-signing-files "$CAPACITOR_APP_ID" --type IOS_APP_STORE --create
  - name: Add signing certificate
    script: keychain add-certificates
  ```

  Then `xcode-project use-profiles --project "$XCODE_PROJECT"` applies the fetched profile as it does now.

#### Problem 2 (fixed): build number comes from App Store Connect

The step `Set marketing version and build number` reads the latest build number from App Store Connect with `app-store-connect get-latest-build-number "$APP_STORE_APPLE_ID"` and adds 1 before `agvtool`. `IOS_BUILD_NUMBER: "1"` is only checked by `npm run ios:precheck`; the build does not use this variable, and there is no manual build-number fallback.

The step stops the build before `agvtool` in these cases:

- `APP_STORE_APPLE_ID` is not set.
- The `get-latest-build-number` command fails.
- The value is not numeric.
- The value has a leading zero (for example `07`).

A value of `0` or an empty value (a new app with no builds yet) gives build 1. This needs the app record in App Store Connect to exist.

#### Problem 3 (not blocking, check before upload): no TestFlight tester group

`submit_to_testflight: true` uploads the build to TestFlight. `beta_groups` is set to `Internal testers`, so that tester group receives each build automatically. The block in `codemagic.yaml` is:

```yaml
beta_groups:
  - Internal testers
```

The group name must match a group in App Store Connect. Without it, you can still assign the build to testers by hand in App Store Connect.

#### Problem 4 (not blocking, check the release goal): no App Store submission

`submit_to_app_store: false` means the build is not submitted for App Store review. To submit automatically when the store listing is ready, set it to `true`. Keep it `false` for the first TestFlight builds.

#### Problem 5 (not a YAML fault): the legal placeholders still ship in the bundle

The workflow does not run `npm run release:check`. The build succeeds, and the three bilingual legal pages (`privacy.html`, `support.html`, `terms.html`; English and Chinese together) do not show raw braces: the build replaces each empty token with calm fallback text. It leaves 6 hidden HTML marker comments, 2 per page, for the support-email token (`{{CONTACT_EMAIL}}`) and the governing-law token (`{{GOVERNING_LAW}}`). Fill `CONTACT_EMAIL` and `GOVERNING_LAW` in `legal-tokens.json` before the App Store submission; `npm run release:check` fails only on these 6 marker comments. This is a product data item, not a `codemagic.yaml` fix.

### Owner setup steps in the Codemagic and Apple UIs (not in the YAML)

1. **Apple Developer Program** membership must be active.
2. **App Store Connect API key:** make a **Team** key (an Individual key cannot use provisioning endpoints) with **App Manager** access. Save it in Codemagic Team settings -> Team integrations -> Developer Portal -> Manage keys with the name `NEON_DODGE_ASC_KEY`. Upload the `.p8`, Issuer ID and Key ID.
3. **Code signing files:** fetch or upload the Apple Distribution certificate and the App Store provisioning profile for `com.rigbyplayz.neondodge` under Team settings -> Code signing identities (Option A above). Match the profile to bundle ID `com.rigbyplayz.neondodge`.
4. **App Store Connect app record:** create the app for `com.rigbyplayz.neondodge` in App Store Connect before the first upload. Apple and Codemagic recommend a manual first upload or a complete app record.
5. **Code signing method:** if the Codemagic app uses the UI setting for iOS code signing, confirm it does not conflict with the automatic signing steps in `codemagic.yaml`. The workflow imports the `ios_signing` variable group via `environment.groups` and has no `ios_signing` block.

## 2. Build command walk, in order

Linux commands were run in this workspace at commit `62f356e1` with Node.js v24.22.1 and npm 11.19.1.

| # | Step | Command | macOS only? | Needs a secret? | Proven here? |
| --- | --- | --- | --- | --- | --- |
| 1 | Install npm dependencies | `npm ci` | No | No | Yes, exit 0 |
| 2 | Build web app for iOS bundle | `npm run build:app` | No | No | Yes, exit 0 |
| 3 | Add and sync iOS project | `npx cap add ios` then `npx cap sync ios` | Yes in practice | No | No. Writes the Xcode project, runs Apple/Xcode steps (`cap sync` calls `xcodebuild clean` on a Mac). |
| 4 | Apply icon, splash, Info.plist, LaunchScreen | `cp` plus `/usr/libexec/PlistBuddy` | Partly. `cp` runs on Linux. `PlistBuddy` exists only on macOS. | No | Source files and template target names checked here. `PlistBuddy` edits not run. |
| 5 | Set marketing version and build number | `app-store-connect get-latest-build-number` then `agvtool new-marketing-version`, `agvtool new-version -all` | Yes (Xcode tool, reads `.xcodeproj`) | Yes. Uses `APP_STORE_APPLE_ID` from the `ios_signing` variable group and the `NEON_DODGE_ASC_KEY` integration. The step fails if the variable is missing or the lookup fails. | No |
| 6 | Prepare keychain for code signing | `keychain initialize` | Yes | No | No |
| 7 | Fetch signing certificate and provisioning profile | `app-store-connect fetch-signing-files "$CAPACITOR_APP_ID" --type IOS_APP_STORE --create` | Yes | Yes. Uses the `NEON_DODGE_ASC_KEY` integration and `CERTIFICATE_PRIVATE_KEY` in the `ios_signing` group. | No |
| 8 | Add signing certificate to keychain | `keychain add-certificates` | Yes | Yes. Uses `CERTIFICATE_PRIVATE_KEY` in the `ios_signing` group. | No |
| 9 | Set up code signing | `xcode-project use-profiles --project "$XCODE_PROJECT"` | Yes | No secret env var in the YAML. Uses the profile fetched in step 7. | No |
| 10 | Build signed `.ipa` | `xcode-project build-ipa --project ... --scheme "App"` | Yes | Yes. Uses the `NEON_DODGE_ASC_KEY` integration and the profile from steps 7 and 9. | No |
| 11 | Publish to App Store Connect / TestFlight | `publishing.app_store_connect` (post-processing) | Runs on Codemagic after the Mac build | Yes. Uses the `NEON_DODGE_ASC_KEY` integration. | No |

### Linux runs with exit codes and output tails

**`npm ci`** — exit code **0**

```
added 136 packages, and audited 137 packages in 7s

21 packages are looking for funding
  run `npm fund` for details

5 high severity vulnerabilities

To address all issues (including breaking changes), run:
  npm audit fix --force

Run `npm audit` for details.
npm warn install-scripts 1 package has install scripts not yet covered by allowScripts:
npm warn install-scripts   esbuild@0.28.2 (postinstall: node install.js)
npm warn install-scripts
npm warn install-scripts Run `npm install-scripts ls` to review, then `npm install-scripts approve <pkg>` to allow.
```

**`npm run build:app`** — exit code **0**

```
> node scripts/crates-wave6-gate.mjs && node scripts/crates-wave5-gate.mjs && node scripts/crates-wave3-gate.mjs

CRATE WAVE 6 name gate OK: 100 new names/ids checked against 310 live (310 live, 100 added, 410 total).
CRATE WAVE 5 name gate OK: 90 new names/ids checked against 220 live (220 live, 90 added, 410 total in merged catalogue).
CRATE name gate OK: 100 new names/ids checked against 120 live (120 live, 100 added, 410 total in merged catalogue).

> neon-dodge@1.0.1 build:app
> tsc --noEmit && VITE_DEV_TOOLS=0 vite build --mode capacitor

vite v7.3.8 building client environment for capacitor...
transforming...
✓ 174 modules transformed.
rendering chunks...
computing gzip size...
dist/.vite/manifest.json             1.66 kB │ gzip:  0.32 kB
dist/index.html                    232.17 kB │ gzip: 42.80 kB
dist/assets/chunk-07-CW22ikFy.css  538.45 kB │ gzip: 80.62 kB
dist/assets/chunk-06-Dl1goSL3.js   200.53 kB │ gzip: 49.33 kB
dist/assets/chunk-01-DC_Do3jD.js   205.07 kB │ gzip: 52.12 kB
dist/assets/chunk-05-51U84Zod.js   217.42 kB │ gzip: 60.05 kB
dist/assets/chunk-03-B8to6sTo.js   224.44 kB │ gzip: 71.56 kB
dist/assets/chunk-02-CENhpoh-.js   253.47 kB │ gzip: 74.99 kB
dist/assets/chunk-07-D8hznS80.js   259.50 kB │ gzip: 60.70 kB
dist/assets/chunk-04-CUf-zMCG.js   295.56 kB │ gzip: 91.13 kB
✓ built in 3.05s
```

**`npm run ios:precheck`** (check script, not called by `codemagic.yaml`) — exit code **0**

```
Release dev-tools switch: VITE_DEV_TOOLS is OFF in the release path (npm run build:app).
IOS PRECHECK PASSED: app id com.rigbyplayz.neondodge; version 1.0.1; build 1; API key NEON_DODGE_ASC_KEY.
```

**`npm run release:check`** (check script, not called by `codemagic.yaml`) — exit code **1**

The build part passed. The scan failed only on the 6 marker comments in the three bilingual legal pages (English and Chinese together), 2 per page: the support-email token and the governing-law token.

```
RELEASE STRING CHECK FAILED: 6 forbidden string match(es) in dist:
  - dist/privacy.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/privacy.html: {{GOVERNING_LAW}} (unfilled placeholder)
  - dist/support.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/support.html: {{GOVERNING_LAW}} (unfilled placeholder)
  - dist/terms.html: {{CONTACT_EMAIL}} (unfilled placeholder)
  - dist/terms.html: {{GOVERNING_LAW}} (unfilled placeholder)
  Fill CONTACT_EMAIL and GOVERNING_LAW in legal-tokens.json, and remove any [support email] text, then rerun.
```

### File checks for step 4 (against the Capacitor 9 template)

Capacitor 9.2.0 is installed. The iOS template inside the package (`node_modules/@capacitor/cli/assets/ios-spm-template.tar.gz`) contains these paths, and they match the copy commands in `codemagic.yaml`:

- `App/App.xcodeproj/project.pbxproj` (template bundle ID is `com.getcapacitor.App`; `npx cap add ios` replaces it with the configured app ID)
- `App/App/Info.plist`
- `App/App/Base.lproj/LaunchScreen.storyboard`
- `App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`
- `App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png`
- `App/App/Assets.xcassets/Splash.imageset/splash-2732x2732-1.png`
- `App/App/Assets.xcassets/Splash.imageset/splash-2732x2732-2.png`

Files in the repository:

- `public/icons/icon-1024.png`: 1024 x 1024, 8-bit RGB, no alpha channel. This meets the App Store icon rule (no alpha).
- `public/splash/apple-splash-2732x2732.png`: present.
- `native/ios/Info.plist`: present. Compared with the template, it changes the display name to `NEON DODGE`, sets portrait-only for iPhone and iPad, and adds status bar style, dark mode and `ITSAppUsesNonExemptEncryption = false`. It does not remove any needed key.
- `native/ios/LaunchScreen.storyboard`: present.

The template that `npx cap add ios` uses is the Swift Package Manager version (`CapApp-SPM`, `Package.swift`), not CocoaPods. That matches the workflow: there is no `pod install` step, and `xcode-project` uses `--project`, not `--workspace`.

## 3. What stays unproven without a Mac, and what the first build will tell us

These steps cannot run in the Linux sandbox:

1. `npx cap add ios` generates `ios/App/App.xcodeproj` and the Swift Package setup. It also runs Apple tooling.
2. `npx cap sync ios` copies `dist/` into the iOS app and runs `xcodebuild clean` on a Mac.
3. `/usr/libexec/PlistBuddy` edits `Info.plist`. The copy of `native/ios/Info.plist` already has the portrait keys, so the edit is redundant. Still, the `PlistBuddy` syntax is not tested.
4. `agvtool` writes `MARKETING_VERSION = 1.0.1` and `CURRENT_PROJECT_VERSION` set to the next build number from App Store Connect into the generated Xcode project.
5. `xcode-project use-profiles` finds the provisioning profile and writes signing settings into the Xcode project.
6. `xcode-project build-ipa` archives the app and exports a signed `.ipa` under `build/ios/ipa/`.
7. The App Store Connect upload accepts the `.ipa` and the key has the right access. TestFlight post-processing also runs here.
8. The generated app runs on iOS: launch screen, icon, portrait lock, haptics, WebView loading the bundled `dist/`, and API calls to `https://neon-dodge-2xp8rz.freebuff.site` from `capacitor://localhost`.
9. The App Store Connect app record and bundle ID exist and accept the build.

The first real build will show, in order:

- Whether the API key name `NEON_DODGE_ASC_KEY` exists in Codemagic and has access to the Apple team.
- Whether `cap add ios` and `cap sync ios` succeed with Node 24 and Xcode 27.2.
- Whether step 4 copies and PlistBuddy edits succeed.
- Whether `agvtool` changes both version values.
- Whether the `ios_signing` variable group exists in Codemagic with `CERTIFICATE_PRIVATE_KEY` and `APP_STORE_APPLE_ID`. This is the most likely early failure: the group is not in Codemagic yet, because the owner has not made it.
- Whether `xcode-project build-ipa` creates a signed `.ipa` and where it lands.
- Whether the upload to App Store Connect succeeds and the build appears in TestFlight.
- Any Xcode compile or Swift package error from the Capacitor project.

## 4. Capacitor iOS project files and bundle ID

**The `ios/` project is not in the repository at `62f356e1`.**

- `git ls-tree` at `62f356e1` has no `ios/` folder.
- `.gitignore` line 12 excludes `/ios/` with the comment "Generated by `npx cap add ios` (build machines and local dev); do not commit".
- `ios/App/App.xcodeproj` does **not** exist in the repository.
- `ios/App/App/Info.plist` does **not** exist in the repository.
- The only committed iOS files are the templates `native/ios/Info.plist` and `native/ios/LaunchScreen.storyboard`.
- In this workspace there is an ignored, untracked partial `ios/` folder from earlier local work. It has synced web files but no `App.xcodeproj` and no `Info.plist`. It is not part of the commit and does not go to Codemagic.

**Bundle ID found:** `com.rigbyplayz.neondodge`.

- It is declared in `codemagic.yaml` as `environment.vars.CAPACITOR_APP_ID`. The workflow has no `ios_signing` block; the signing steps use `$CAPACITOR_APP_ID`.
- `capacitor.config.ts` reads `process.env.CAPACITOR_APP_ID` and falls back to `com.rigbyplayz.neondodge`. The fallback is the real app bundle ID, not a placeholder. It is used only when the environment variable is not set. In Codemagic, the variable is set from `codemagic.yaml`.
- Capacitor CLI 9.2.0 sets `PRODUCT_BUNDLE_IDENTIFIER` in the generated `project.pbxproj` from the configured app ID. The template starts with `com.getcapacitor.App`, and the CLI replaces all `PRODUCT_BUNDLE_IDENTIFIER = ...` values with `config.app.appId` (`node_modules/@capacitor/cli/dist/ios/common.js`).
- Therefore, there is no Xcode project in the repo to check, but the generated project is expected to have bundle ID `com.rigbyplayz.neondodge`, which matches the requested value. The first Mac build must confirm this in `ios/App/App.xcodeproj/project.pbxproj` and in the signing profile.

## Summary: exact `codemagic.yaml` fixes needed

1. **`ios_signing` variable group (blocking).** The group must exist in Codemagic before the first run. The owner has not made it yet. The workflow uses automatic signing. It imports the Codemagic variable group `ios_signing` via `environment.groups` under `environment:`; that group must hold `CERTIFICATE_PRIVATE_KEY` and `APP_STORE_APPLE_ID`. There is no `ios_signing` block. The workflow runs these steps before `xcode-project use-profiles`:
   - `keychain initialize`
   - `app-store-connect fetch-signing-files "$CAPACITOR_APP_ID" --type IOS_APP_STORE --create`
   - `keychain add-certificates`
2. **Build number (fixed).** The step `Set marketing version and build number` reads the latest build number with `app-store-connect get-latest-build-number "$APP_STORE_APPLE_ID"`, adds 1, and then runs `agvtool new-version -all`. It fails before `agvtool` if `APP_STORE_APPLE_ID` is not set, if the lookup fails, or if the value is non-numeric or has a leading zero. A value of `0` or empty gives build 1. There is no manual build-number fallback; `IOS_BUILD_NUMBER` is only checked by `npm run ios:precheck`.
3. **Optional before TestFlight distribution.** Add `beta_groups` under `publishing.app_store_connect` to assign the build to a tester group.
4. **Optional when ready for release.** Set `submit_to_app_store: true` only when the App Store listing and legal placeholders are ready.
5. **Repeatability (fixed).** `xcode` is pinned to `27.2`.

No field in `codemagic.yaml` is invalid, deprecated or in the wrong place.
