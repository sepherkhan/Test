# iOS precheck (1.0.1)

`npm run ios:precheck` checks the iOS wrapper config before a paid Codemagic build.
It is pure Node and runs fast. It does not build the app and does not use the network.

## What the script checks

The script reads `package.json`, `capacitor.config.ts` and `codemagic.yaml` at the repository root.
It fails with a clear message when any of these is wrong:

1. **Placeholder app id**: the app id in `capacitor.config.ts`, or `CAPACITOR_APP_ID` / `ios_signing.bundle_identifier` in `codemagic.yaml`, still contains `com.example`.
2. **App id mismatch**: when `codemagic.yaml` has a literal `ios_signing.bundle_identifier`, the app id that `capacitor.config.ts` resolves to does not match it exactly.
   When the workflow uses automatic signing (`app-store-connect fetch-signing-files`), the literal `bundle_identifier` is optional because signing uses `CAPACITOR_APP_ID`.
   When `capacitor.config.ts` reads `process.env.CAPACITOR_APP_ID`, the script uses the `CAPACITOR_APP_ID` value from `codemagic.yaml` (or the environment, or the fallback).
3. **Version mismatch**: the version in `package.json`, `capacitor.config.ts` and `codemagic.yaml` (`IOS_MARKETING_VERSION`) do not all say `1.0.1`.
   Capacitor's own config type has no version field, so `capacitor.config.ts` carries `version: '1.0.1'` as an extra field for this check.
4. **Build number**: `IOS_BUILD_NUMBER` in `codemagic.yaml` is missing or is not a positive whole number (for example `1`).
5. **API key name**: `integrations.app_store_connect` in `codemagic.yaml` is not `NEON_DODGE_ASC_KEY`.
6. **Release dev-tools switch**: the repository has a real switch, `VITE_DEV_TOOLS`.
   In `src/config/flags.ts`, DEV tools are OFF when `VITE_DEV_TOOLS` is set to `0` (or any value other than `1`).
   The script checks that the Codemagic release path (`npm run build:app`) sets `VITE_DEV_TOOLS=0`, and that `.env.capacitor` does not turn it back on.
   If no switch exists in the repository, the script prints `no release dev-tools switch found` and stops that check without failing.
7. **iPhone-only device family**: `codemagic.yaml` must set `TARGETED_DEVICE_FAMILY = 1` (iPhone-only) for the generated Xcode project, and calls `scripts/patch-ios-device-family.mjs` to set it.
   If `ios/App/App.xcodeproj/project.pbxproj` exists (after `npx cap add ios`), the script checks that file too and fails on any value other than `1`.
   An iPad app must support all four orientations unless it opts out with `UIRequiresFullScreen`, and iPadOS 26 and later ignore that key.

## How to run it

```bash
npm run ios:precheck
```

Exit 0 prints `IOS PRECHECK PASSED`.
Exit 1 prints `IOS PRECHECK FAILED` and one line per problem.

Unit tests for the script:

```bash
node --test tests/ios-precheck.test.mjs
```

The test builds a passing fixture and one failing fixture per check in a temp folder, then runs the script with `--root <folder>`.

## What it cannot check without a Mac

These steps only run on the Codemagic macOS machine. The script cannot confirm them:

- `npx cap add ios` and `npx cap sync ios` create the Xcode project.
- `PlistBuddy` edits `Info.plist` (portrait lock) and `scripts/patch-ios-device-family.mjs` sets `TARGETED_DEVICE_FAMILY = 1` in `App.xcodeproj` (the precheck checks that file when it is present). The patch script is proven against a fixture on Linux only, not on a real Codemagic Mac build; check the log that the patch step and the precheck pass.
- `agvtool` writes the version and build number into `App.xcodeproj`.
- `xcode-project use-profiles` sets up code signing with the API key and bundle ID.
- `xcode-project build-ipa` produces the signed `.ipa` in `build/ios/ipa/`.
- The App Store Connect upload to TestFlight, and that the key has access to the app.
- That the App Store bundle ID and API key name exist in your Apple and Codemagic accounts.

Look at these on the first Codemagic build, as described in [WRAPPER-FIRST-RUN-1.0.1.md](WRAPPER-FIRST-RUN-1.0.1.md).
`npm run release:check` is a separate check. It still fails on the two empty legal values in `legal-tokens.json` by design.
