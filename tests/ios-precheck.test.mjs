import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts', 'ios-precheck.mjs');

function fixtureFiles() {
  return {
    'package.json': JSON.stringify(
      {
        name: 'neon-dodge',
        private: true,
        version: '1.0.1',
        scripts: {
          build: 'tsc --noEmit && VITE_DEV_TOOLS=${VITE_DEV_TOOLS:-0} vite build',
          'build:app': 'tsc --noEmit && VITE_DEV_TOOLS=0 vite build --mode capacitor',
        },
      },
      null,
      2,
    ),
    'capacitor.config.ts': `import type { CapacitorConfig } from '@capacitor/cli';
const appId = process.env.CAPACITOR_APP_ID || 'com.rigbyplayz.neondodge';
type WrapperConfig = CapacitorConfig & { version: string };
const config: WrapperConfig = {
  appId,
  appName: 'NEON DODGE',
  version: '1.0.1',
};
export default config;
`,
    'codemagic.yaml': `workflows:
  neon-dodge-ios:
    integrations:
      app_store_connect: NEON_DODGE_ASC_KEY
    environment:
      ios_signing:
        distribution_type: app_store
        bundle_identifier: com.rigbyplayz.neondodge
      vars:
        CAPACITOR_APP_ID: "com.rigbyplayz.neondodge"
        IOS_MARKETING_VERSION: "1.0.1"
        IOS_BUILD_NUMBER: "1"
    scripts:
      - name: Build the web app for the iOS bundle
        script: |
          npm run build:app
      - name: Apply app icon, launch screen and Info.plist
        script: |
          PBXPROJ=ios/App/App.xcodeproj/project.pbxproj
          sed -i '' -E 's/TARGETED_DEVICE_FAMILY = "?[0-9,]+"?;/TARGETED_DEVICE_FAMILY = 1;/g' "$PBXPROJ"
`,
    'src/config/flags.ts': `const devToolsSetting = import.meta.env?.VITE_DEV_TOOLS;
export const DEV_TOOLS_ENABLED = devToolsSetting === undefined || devToolsSetting === '1';
`,
    '.env.capacitor': 'VITE_API_BASE_URL=https://example.invalid\nVITE_DEV_TOOLS=0\n',
  };
}

function makeFixture(overrides = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'neon-ios-precheck-'));
  const files = { ...fixtureFiles(), ...overrides };
  for (const [rel, content] of Object.entries(files)) {
    if (content === null) continue;
    const full = path.join(root, rel);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

function runPrecheck(root) {
  return spawnSync(process.execPath, [SCRIPT, '--root', root], { cwd: ROOT, encoding: 'utf8' });
}

function withFixture(overrides, fn) {
  const root = makeFixture(overrides);
  try {
    return fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('the ios:precheck npm script runs the precheck', () => {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['ios:precheck'], 'node scripts/ios-precheck.mjs');
});

test('ios precheck passes with a good config and reports the dev-tools switch is OFF', () => {
  withFixture({}, (root) => {
    const result = runPrecheck(root);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout, /IOS PRECHECK PASSED/);
    assert.match(result.stdout, /Release dev-tools switch: VITE_DEV_TOOLS is OFF/);
  });
});

test('fails when the capacitor app id still has com.example', () => {
  withFixture(
    {
      'capacitor.config.ts': `const config = {
  appId: 'com.example.neondodge',
  appName: 'NEON DODGE',
  version: '1.0.1',
};
export default config;
`,
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /IOS PRECHECK FAILED/);
      assert.match(result.stderr, /capacitor\.config\.ts .*com\.example/);
    },
  );
});

test('fails when the codemagic app id or bundle id still has com.example', () => {
  withFixture(
    {
      'capacitor.config.ts': `const config = {
  appId: 'com.rigbyplayz.neondodge',
  appName: 'NEON DODGE',
  version: '1.0.1',
};
export default config;
`,
      'codemagic.yaml': fixtureFiles()['codemagic.yaml']
        .replace('CAPACITOR_APP_ID: "com.rigbyplayz.neondodge"', 'CAPACITOR_APP_ID: "com.example.neondodge"')
        .replace('bundle_identifier: com.rigbyplayz.neondodge', 'bundle_identifier: com.example.neondodge'),
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /codemagic\.yaml CAPACITOR_APP_ID .*com\.example/);
      assert.match(result.stderr, /codemagic\.yaml ios_signing\.bundle_identifier .*com\.example/);
    },
  );
});

test('fails when the capacitor app id and bundle identifier do not match', () => {
  withFixture(
    {
      'capacitor.config.ts': `const config = {
  appId: 'com.rigbyplayz.neondodge',
  appName: 'NEON DODGE',
  version: '1.0.1',
};
export default config;
`,
      'codemagic.yaml': fixtureFiles()['codemagic.yaml']
        .replace('CAPACITOR_APP_ID: "com.rigbyplayz.neondodge"', 'CAPACITOR_APP_ID: "com.rigbyplayz.other"')
        .replace('bundle_identifier: com.rigbyplayz.neondodge', 'bundle_identifier: com.rigbyplayz.other'),
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /App id mismatch/);
      assert.match(result.stderr, /com\.rigbyplayz\.neondodge/);
      assert.match(result.stderr, /com\.rigbyplayz\.other/);
    },
  );
});

test('fails when package.json version is not 1.0.1', () => {
  withFixture(
    {
      'package.json': fixtureFiles()['package.json'].replace('"version": "1.0.1"', '"version": "1.0.2"'),
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /package\.json version is "1\.0\.2"/);
    },
  );
});

test('fails when capacitor.config.ts version is not 1.0.1', () => {
  withFixture(
    {
      'capacitor.config.ts': fixtureFiles()['capacitor.config.ts'].replace("version: '1.0.1'", "version: '1.0.0'"),
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /capacitor\.config\.ts version is "1\.0\.0"/);
    },
  );
});

test('fails when codemagic IOS_MARKETING_VERSION is not 1.0.1', () => {
  withFixture(
    {
      'codemagic.yaml': fixtureFiles()['codemagic.yaml'].replace('IOS_MARKETING_VERSION: "1.0.1"', 'IOS_MARKETING_VERSION: "1.0.2"'),
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /IOS_MARKETING_VERSION is "1\.0\.2"/);
    },
  );
});

test('fails when the build number is missing or not a positive whole number', () => {
  withFixture(
    {
      'codemagic.yaml': fixtureFiles()['codemagic.yaml'].replace('        IOS_BUILD_NUMBER: "1"\n', ''),
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /missing IOS_BUILD_NUMBER/);
    },
  );

  for (const value of ['"0"', '"-1"', '"1.5"', '"abc"']) {
    withFixture(
      {
        'codemagic.yaml': fixtureFiles()['codemagic.yaml'].replace('IOS_BUILD_NUMBER: "1"', `IOS_BUILD_NUMBER: ${value}`),
      },
      (root) => {
        const result = runPrecheck(root);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /IOS_BUILD_NUMBER .*positive whole number/);
      },
    );
  }
});

test('fails when the App Store Connect key name is not NEON_DODGE_ASC_KEY', () => {
  withFixture(
    {
      'codemagic.yaml': fixtureFiles()['codemagic.yaml'].replace('app_store_connect: NEON_DODGE_ASC_KEY', 'app_store_connect: OTHER_KEY'),
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /app_store_connect is "OTHER_KEY"; it must be NEON_DODGE_ASC_KEY/);
    },
  );
});

test('fails when the release path does not set the dev-tools switch OFF', () => {
  withFixture(
    {
      'package.json': fixtureFiles()['package.json'].replace(
        'VITE_DEV_TOOLS=0 vite build --mode capacitor',
        'VITE_DEV_TOOLS=1 vite build --mode capacitor',
      ),
      '.env.capacitor': null,
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /Release build script "build:app".*VITE_DEV_TOOLS=1/);
    },
  );

  withFixture(
    {
      'package.json': fixtureFiles()['package.json'].replace(
        'tsc --noEmit && VITE_DEV_TOOLS=0 vite build --mode capacitor',
        'tsc --noEmit && vite build --mode capacitor',
      ),
      '.env.capacitor': null,
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /does not set VITE_DEV_TOOLS=0/);
    },
  );
});

test('fails when codemagic.yaml does not set the iPhone-only device family', () => {
  withFixture(
    {
      'codemagic.yaml': fixtureFiles()['codemagic.yaml'].replace(
        /TARGETED_DEVICE_FAMILY = 1;/g,
        'TARGETED_DEVICE_FAMILY = "1,2";',
      ),
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /IOS PRECHECK FAILED/);
      assert.match(result.stderr, /iPhone-only/);
    },
  );

  withFixture(
    {
      'codemagic.yaml': fixtureFiles()['codemagic.yaml'].replace(/TARGETED_DEVICE_FAMILY/g, 'DEVICE_FAMILY_OTHER'),
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /codemagic\.yaml does not set TARGETED_DEVICE_FAMILY = 1/);
    },
  );
});

test('fails when the generated Xcode project is not iPhone-only', () => {
  withFixture(
    {
      'ios/App/App.xcodeproj/project.pbxproj': `\t\t\t\tTARGETED_DEVICE_FAMILY = "1,2";\n`,
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /project\.pbxproj sets TARGETED_DEVICE_FAMILY to "1,2"/);
    },
  );

  withFixture(
    {
      'ios/App/App.xcodeproj/project.pbxproj': `\t\t\t\tTARGETED_DEVICE_FAMILY = 1;\n`,
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 0, result.stderr || result.stdout);
      assert.match(result.stdout, /device family iPhone-only/);
    },
  );
});

test('prints "no release dev-tools switch found" when the repo has no switch', () => {
  withFixture(
    {
      'src/config/flags.ts': null,
      '.env.capacitor': 'VITE_API_BASE_URL=https://example.invalid\n',
    },
    (root) => {
      const result = runPrecheck(root);
      assert.equal(result.status, 0, result.stderr || result.stdout);
      assert.match(result.stdout, /no release dev-tools switch found/);
      assert.match(result.stdout, /IOS PRECHECK PASSED/);
    },
  );
});
