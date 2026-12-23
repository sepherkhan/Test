# iOS wrapper: what to set and what to check on the first Codemagic run

The iOS app is built by Codemagic (a cloud build service with Mac machines).
The build steps are in `codemagic.yaml` at the root of the repository.
The iOS project folder (`ios/`) is not stored in the repository; Codemagic makes it fresh on every build.

Some steps could not be tested on a Linux computer.
These steps are marked `CHECK` in `codemagic.yaml`.
Look at each one on the first build.

## Values to set before the first run

1. **Bundle ID** (`CAPACITOR_APP_ID`)
   - Open `codemagic.yaml`.
   - Set `CAPACITOR_APP_ID` under `environment.vars` to the real App Store bundle ID.
   - The current value is `com.rigbyplayz.neondodge`. Change it if Apple gave you a different ID.
   - The fallback in `capacitor.config.ts` is also `com.rigbyplayz.neondodge`.

2. **App Store Connect API key** (`NEON_DODGE_ASC_KEY`)
   - In App Store Connect, make an API key with the App Manager role. Download the `.p8` key file one time.
   - In Codemagic, go to Team settings > Team integrations > Developer Portal > Manage keys.
   - Add the key with the name `NEON_DODGE_ASC_KEY`. This name must match `integrations.app_store_connect` in `codemagic.yaml`.
   - This is a Team key in Codemagic (Team settings > Team integrations > Developer Portal), not an environment variable. The key needs App Manager access in App Store Connect.

3. **Version numbers**
   - `IOS_MARKETING_VERSION` is the version the user sees. It must match `version` in `package.json` and `capacitor.config.ts`. On this branch (`02bb562`), all three are `1.0.1`; the 1.0.2 release needs `1.0.2` in all three.
   - `IOS_BUILD_NUMBER` is only checked by `npm run ios:precheck`. It is `1` now. The build does not use it for the build number.
   - The "Set marketing version and build number" step reads the latest build number from App Store Connect (`app-store-connect get-latest-build-number "$APP_STORE_APPLE_ID"`), adds 1, and sets the version and build number with `agvtool`. A new app with no earlier build gets build 1.
   - That step exits 1 if `APP_STORE_APPLE_ID` is not set. Put `APP_STORE_APPLE_ID` (the app's Apple ID from App Store Connect) in the `ios_signing` variable group in Codemagic.

4. **Certificate private key** (`CERTIFICATE_PRIVATE_KEY`)
   - Add `CERTIFICATE_PRIVATE_KEY` as a secret environment variable in Codemagic.
   - Use the private key of your Apple Distribution certificate, or make a new 2048 bit RSA key (see the Codemagic automatic code signing docs).
   - The build uses it to fetch or create the certificate and provisioning profile for `CAPACITOR_APP_ID`.
   - Put `APP_STORE_APPLE_ID` and `CERTIFICATE_PRIVATE_KEY` in the Codemagic variable group named `ios_signing`, because `codemagic.yaml` imports that group with `groups: [ios_signing]`.

5. **TestFlight tester group** (`beta_groups`)
   - `codemagic.yaml` names the group `Internal testers`.
   - Make sure a group with this name exists in App Store Connect under TestFlight > Internal Testing, or change the name in `codemagic.yaml`.
   - Set the group to Manual distribution. Codemagic cannot add a build to a group set to Automatic.

## iPhone-only App Store build

- **What changed**: after `npx cap add ios`, the Codemagic step calls `scripts/patch-ios-device-family.mjs`, which sets `TARGETED_DEVICE_FAMILY = 1` in `ios/App/App.xcodeproj/project.pbxproj`, so the app is iPhone-only. `npm run ios:precheck` fails if `codemagic.yaml` or the generated project is not iPhone-only, and Codemagic runs that check after the patch and before signing.
- **Why**: Apple rejects an iPad app that does not support all four orientations unless it opts out with `UIRequiresFullScreen`. That key is absent, and iPadOS 26 and later ignore it. This portrait game therefore ships as an iPhone-only app.
- **If you later want the iPad app**: change the Codemagic patch and the precheck to `TARGETED_DEVICE_FAMILY = 1,2` (or `2`), and add all four orientations for iPad in `Info.plist` and the Codemagic plist step; `UIRequiresFullScreen` is not enough on iPadOS 26 and later.
- **Proven on a fixture on Linux, not on a Mac**: `scripts/patch-ios-device-family.mjs` passes its test against a copy of a Capacitor `project.pbxproj` (`tests/fixtures/capacitor-project.pbxproj`). It has not run on a real project from `npx cap add ios` on a Codemagic Mac. On the first build, check the log shows the patch step succeeded and `npm run ios:precheck` passed.

## Steps marked CHECK in `codemagic.yaml`

1. **App Store Connect key name** (`integrations.app_store_connect: NEON_DODGE_ASC_KEY`)
   - On the first run, the signing step fails if Codemagic cannot find a key with this name.
   - Fix: add the key with this exact name, or change the name in the file to match your key.

2. **Bundle ID in signing** (`CAPACITOR_APP_ID: com.rigbyplayz.neondodge`)
   - This value must match the bundle ID of the app in your Apple Developer account and App Store Connect.
   - Fix: if the signing step reports a profile or bundle ID error, make the values the same.

3. **Version number step** (`agvtool new-marketing-version` and `agvtool new-version -all`)
   - This step writes the version and build number into the Xcode project.
   - Look at the log: it should show the new version and build number with no error.
   - Fix: if it fails, check that `ios/App/App.xcodeproj` exists after the "Add and sync" step.

4. **Signed `.ipa` output** (`xcode-project build-ipa` and `build/ios/ipa/*.ipa`)
   - Look at the artifacts of the run. A file that ends in `.ipa` must be there.
   - Look at the "Build the signed .ipa" log: it should end with success.
   - Fix: if the log shows a scheme or project error, check `XCODE_PROJECT` and `XCODE_SCHEME` against the generated `ios/App` folder.

## Other things to look at on the first run

- **Node and Xcode versions**: Capacitor 9 needs Node.js 24 or newer and Xcode 27 or newer.
  The file uses `node: 24` and `xcode: 27.2`.
  If Codemagic no longer offers 27.2, change `xcode:` to an available version of 27 or newer.
- **Upload to TestFlight**: after the build, the run uploads the `.ipa` to TestFlight.
  Check that the app appears in TestFlight in App Store Connect.
- **Portrait lock (iPhone)**: the App Store build is iPhone-only and the build sets portrait only in `Info.plist`.
  After you install the TestFlight build, turn the phone and check that the game stays upright.
- **Offline start**: the game works without a network connection. Turn on airplane mode and open the app.
- **Signing permission**: the API key must have access to the app in App Store Connect.
  If the upload fails with a permission error, check the key role and the app's team.
- **Optional - internal-only TestFlight builds**: `xcode-project use-profiles` in `codemagic.yaml` can take `--custom-export-options='{"testFlightInternalTestingOnly": true}'`. Use this only when a build should go to internal testers only, without Apple beta review.
