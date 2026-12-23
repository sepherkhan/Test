#!/usr/bin/env node
/**
 * iOS precheck.
 *
 * Catches mistakes in the iOS wrapper config before a paid Codemagic build.
 * Pure Node, no extra dependencies.
 *
 * Usage:
 *   npm run ios:precheck
 *   node scripts/ios-precheck.mjs
 *   node scripts/ios-precheck.mjs --root <folder with package.json, capacitor.config.ts, codemagic.yaml>
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPECTED_VERSION = '1.0.1';
const EXPECTED_ASC_KEY = 'NEON_DODGE_ASC_KEY';

function parseArgs(argv) {
  let root = ROOT;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--root') {
      root = argv[++i];
      if (!root) throw new Error('--root needs a folder path.');
    } else if (arg.startsWith('--root=')) {
      root = arg.slice('--root='.length);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { root: path.resolve(root) };
}

function readIfExists(file) {
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

/** Remove quotes and inline comments from one YAML scalar value. */
function yamlScalar(raw) {
  let value = String(raw ?? '').trim();
  if (!value) return '';
  const quote = value[0];
  if (quote === '"' || quote === "'") {
    const end = value.indexOf(quote, 1);
    if (end > 0) return value.slice(1, end);
  }
  value = value.replace(/\s+#.*$/, '').trim();
  return value;
}

function findYamlValue(text, key) {
  if (typeof text !== 'string') return null;
  const re = new RegExp(`^[ \\t]*(?:-[ \\t]+)?${key}:[ \\t]*(.*)$`, 'm');
  const match = text.match(re);
  if (!match) return null;
  return yamlScalar(match[1]);
}

function parseCapacitorConfig(text) {
  const envMatch = text.match(
    /process\.env(?:\.([A-Z0-9_]+)|\[['"]([A-Z0-9_]+)['"]\])\s*(?:\|\||\?\?)\s*['"]([^'"]+)['"]/,
  );
  const directMatch = text.match(/\bappId\s*:\s*['"]([^'"]+)['"]/);
  const versionMatch = text.match(/\bversion\s*:\s*['"]([^'"]+)['"]/);
  return {
    appIdEnv: envMatch ? envMatch[1] || envMatch[2] : null,
    appIdFallback: envMatch ? envMatch[3] : null,
    appId: directMatch ? directMatch[1] : null,
    version: versionMatch ? versionMatch[1] : null,
  };
}

function listNpmRunScripts(yaml) {
  return [...yaml.matchAll(/npm\s+run\s+([A-Za-z0-9:_-]+)/g)].map((match) => match[1]);
}

function readDevToolsSwitch(root) {
  for (const rel of [
    'src/config/flags.ts',
    'src/config/flags.js',
    'src/config/flags.mjs',
    'vite.config.ts',
    'vite.config.js',
    'vite.config.mjs',
  ]) {
    const text = readIfExists(path.join(root, rel));
    if (text && /\bVITE_DEV_TOOLS\b/.test(text)) return 'VITE_DEV_TOOLS';
  }
  return null;
}

/** True when VITE_DEV_TOOLS is set OFF: literal 0, or the shell default ${VITE_DEV_TOOLS:-0}. */
function isOffValue(value) {
  if (value === undefined || value === null) return false;
  const text = String(value).trim();
  return text === '0' || /^\$\{VITE_DEV_TOOLS:-0\}$/.test(text);
}

function runPrecheck(root) {
  const failures = [];
  const fail = (message) => failures.push(message);

  const pkgText = readIfExists(path.join(root, 'package.json'));
  const capText = readIfExists(path.join(root, 'capacitor.config.ts'));
  const yamlText = readIfExists(path.join(root, 'codemagic.yaml'));

  let pkg = null;
  if (pkgText === null) fail('package.json not found.');
  else {
    try {
      pkg = JSON.parse(pkgText);
    } catch (error) {
      fail(`package.json is not valid JSON: ${error.message}`);
    }
  }
  if (capText === null) fail('capacitor.config.ts not found.');
  if (yamlText === null) fail('codemagic.yaml not found.');

  const cap = capText === null ? null : parseCapacitorConfig(capText);
  const yaml = yamlText ?? '';

  const codemagicAppId = yamlText === null ? null : findYamlValue(yaml, 'CAPACITOR_APP_ID');
  const bundleId = yamlText === null ? null : findYamlValue(yaml, 'bundle_identifier');
  const marketingVersion = yamlText === null ? null : findYamlValue(yaml, 'IOS_MARKETING_VERSION');
  const buildNumber = yamlText === null ? null : findYamlValue(yaml, 'IOS_BUILD_NUMBER');
  const ascKey = yamlText === null ? null : findYamlValue(yaml, 'app_store_connect');

  // Resolve the app id that capacitor.config.ts will use.
  // When the file reads process.env.CAPACITOR_APP_ID, the Codemagic value is used.
  let capacitorAppId = null;
  if (cap) {
    if (cap.appIdEnv) {
      capacitorAppId = codemagicAppId || process.env[cap.appIdEnv] || cap.appIdFallback || null;
    } else {
      capacitorAppId = cap.appId;
    }
  }

  // 1. App id placeholder checks.
  if (cap && capacitorAppId === null) {
    fail('Cannot read the app id from capacitor.config.ts.');
  } else if (capacitorAppId && /com\.example/i.test(capacitorAppId)) {
    fail(`capacitor.config.ts resolves the app id to "${capacitorAppId}", which still contains "com.example". Set CAPACITOR_APP_ID to the real App Store bundle ID.`);
  }
  // Automatic signing fetches signing files for CAPACITOR_APP_ID at build time,
  // so the literal ios_signing.bundle_identifier is not needed in that case.
  const automaticSigning = /app-store-connect\s+fetch-signing-files\b/.test(yaml);
  if (yamlText !== null) {
    for (const [label, value] of [
      ['CAPACITOR_APP_ID', codemagicAppId],
      ['ios_signing.bundle_identifier', bundleId],
    ]) {
      if (value === null) {
        if (label === 'ios_signing.bundle_identifier' && automaticSigning) continue;
        fail(`codemagic.yaml is missing ${label}.`);
      } else if (!value) fail(`codemagic.yaml has an empty ${label}.`);
      else if (/com\.example/i.test(value)) {
        fail(`codemagic.yaml ${label} is "${value}", which still contains "com.example". Set the real App Store bundle ID.`);
      }
    }
  }

  // 2. App id / bundle id match.
  if (capacitorAppId && bundleId && capacitorAppId !== bundleId) {
    fail(
      `App id mismatch: capacitor.config.ts resolves to "${capacitorAppId}" but codemagic.yaml ios_signing.bundle_identifier is "${bundleId}". They must match exactly.`,
    );
  }

  // 3. Version check in all three files.
  if (pkg && pkg.version !== EXPECTED_VERSION) {
    fail(`package.json version is "${pkg.version ?? 'missing'}"; it must be "${EXPECTED_VERSION}".`);
  }
  if (cap) {
    if (cap.version === null) {
      fail(`capacitor.config.ts has no version; it must be "${EXPECTED_VERSION}".`);
    } else if (cap.version !== EXPECTED_VERSION) {
      fail(`capacitor.config.ts version is "${cap.version}"; it must be "${EXPECTED_VERSION}".`);
    }
  }
  if (yamlText !== null) {
    if (marketingVersion === null || marketingVersion === '') {
      fail(`codemagic.yaml is missing IOS_MARKETING_VERSION; it must be "${EXPECTED_VERSION}".`);
    } else if (marketingVersion !== EXPECTED_VERSION) {
      fail(`codemagic.yaml IOS_MARKETING_VERSION is "${marketingVersion}"; it must be "${EXPECTED_VERSION}".`);
    }
  }

  // 4. iOS build number.
  if (yamlText !== null) {
    if (buildNumber === null || buildNumber === '') {
      fail('codemagic.yaml is missing IOS_BUILD_NUMBER. Set a positive whole number (for example "1").');
    } else if (!/^[1-9]\d*$/.test(buildNumber)) {
      fail(`codemagic.yaml IOS_BUILD_NUMBER is "${buildNumber}"; it must be a positive whole number (for example "1").`);
    }
  }

  // 5. App Store Connect API key name.
  if (yamlText !== null) {
    if (ascKey === null || ascKey === '') {
      fail(`codemagic.yaml is missing integrations.app_store_connect; it must be ${EXPECTED_ASC_KEY}.`);
    } else if (ascKey !== EXPECTED_ASC_KEY) {
      fail(`codemagic.yaml integrations.app_store_connect is "${ascKey}"; it must be ${EXPECTED_ASC_KEY}.`);
    }
  }

  // 6. Release dev-tools switch.
  const switchName = readDevToolsSwitch(root);
  let devToolsLine = null;
  if (!switchName) {
    devToolsLine = 'no release dev-tools switch found';
  } else if (yamlText !== null && pkg) {
    const yamlVarFlag = findYamlValue(yaml, 'VITE_DEV_TOOLS');
    if (yamlVarFlag !== null && !isOffValue(yamlVarFlag)) {
      fail(`codemagic.yaml sets VITE_DEV_TOOLS to "${yamlVarFlag}"; release builds must set VITE_DEV_TOOLS=0.`);
    }

    const scripts = pkg.scripts ?? {};
    const runNames = listNpmRunScripts(yaml);
    const buildScriptName = runNames.find((name) => typeof scripts[name] === 'string' && /\bvite\s+build\b/.test(scripts[name]));
    const buildScript = buildScriptName ? scripts[buildScriptName] : null;

    let releaseLabel = null;
    let releaseFlagsOff = false;
    if (buildScript) {
      releaseLabel = `npm run ${buildScriptName}`;
      const flag = buildScript.match(/VITE_DEV_TOOLS=([^\s&]+)/)?.[1];
      if (flag !== undefined) {
        if (!isOffValue(flag)) {
          fail(
            `Release build script "${buildScriptName}" in package.json sets VITE_DEV_TOOLS=${flag}. The Codemagic release path must set VITE_DEV_TOOLS=0.`,
          );
        } else {
          releaseFlagsOff = true;
        }
      }
    } else {
      const direct = yaml.match(/VITE_DEV_TOOLS=([^\s&]+)[^\n]*\bvite\s+build\b/);
      if (direct) {
        releaseLabel = 'direct vite build';
        if (!isOffValue(direct[1])) {
          fail(`codemagic.yaml release build sets VITE_DEV_TOOLS=${direct[1]}; release builds must set VITE_DEV_TOOLS=0.`);
        } else {
          releaseFlagsOff = true;
        }
      }
    }

    const envText = readIfExists(path.join(root, '.env.capacitor'));
    const envFlagMatch = envText === null ? null : envText.match(/^[ \t]*VITE_DEV_TOOLS=(.*)$/m);
    const envFlag = envFlagMatch ? yamlScalar(envFlagMatch[1]) : undefined;
    if (envFlag !== undefined) {
      if (!isOffValue(envFlag)) {
        fail(`.env.capacitor sets VITE_DEV_TOOLS=${envFlag}; release builds must set VITE_DEV_TOOLS=0.`);
      } else {
        releaseFlagsOff = true;
      }
    }

    if (!releaseLabel) {
      fail(
        'codemagic.yaml release path has no build script that runs vite build (expected npm run build:app). Cannot confirm VITE_DEV_TOOLS=0.',
      );
    } else if (!releaseFlagsOff) {
      fail(`The release path (${releaseLabel}) does not set VITE_DEV_TOOLS=0. Add VITE_DEV_TOOLS=0 to the release build.`);
    } else {
      devToolsLine = `Release dev-tools switch: VITE_DEV_TOOLS is OFF in the release path (${releaseLabel}).`;
    }
  }

  // 7. iPhone-only device family (App Store build).
  // An iPad app must support all four orientations unless it opts out with
  // UIRequiresFullScreen; that key is absent, and iPadOS 26 and later ignore it.
  // This portrait game ships as iPhone-only: TARGETED_DEVICE_FAMILY = 1.
  const deviceFamilyRe = /TARGETED_DEVICE_FAMILY\s*=\s*["']?([0-9][0-9,]*)["']?/g;
  const deviceFamilyValues = (text) => [...text.matchAll(deviceFamilyRe)].map((match) => match[1]);
  if (yamlText !== null) {
    const values = deviceFamilyValues(yaml);
    if (values.length === 0) {
      fail('codemagic.yaml does not set TARGETED_DEVICE_FAMILY = 1 (iPhone-only). An iPad app must support all four orientations; patch the generated Xcode project to TARGETED_DEVICE_FAMILY = 1.');
    } else {
      for (const value of values) {
        if (value !== '1') {
          fail(`codemagic.yaml sets TARGETED_DEVICE_FAMILY to "${value}"; the App Store build must be iPhone-only (TARGETED_DEVICE_FAMILY = 1).`);
          break;
        }
      }
    }
  }
  const pbxText = readIfExists(path.join(root, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj'));
  if (pbxText !== null) {
    const values = deviceFamilyValues(pbxText);
    if (values.length === 0) {
      fail('ios/App/App.xcodeproj/project.pbxproj has no TARGETED_DEVICE_FAMILY setting; the App Store build must be iPhone-only (TARGETED_DEVICE_FAMILY = 1).');
    } else {
      const bad = [...new Set(values.filter((value) => value !== '1'))];
      if (bad.length > 0) {
        fail(`ios/App/App.xcodeproj/project.pbxproj sets TARGETED_DEVICE_FAMILY to "${bad.join('", "')}"; the App Store build must be iPhone-only (TARGETED_DEVICE_FAMILY = 1).`);
      }
    }
  }

  // Report.
  if (devToolsLine) console.log(devToolsLine);
  if (failures.length > 0) {
    console.error(`IOS PRECHECK FAILED: ${failures.length} problem(s):`);
    for (const message of failures) console.error(`  - ${message}`);
    return 1;
  }
  console.log(
    `IOS PRECHECK PASSED: app id ${capacitorAppId}; version ${EXPECTED_VERSION}; build ${buildNumber}; API key ${ascKey}; device family iPhone-only.`,
  );
  return 0;
}

const { root } = parseArgs(process.argv.slice(2));
process.exit(runPrecheck(root));
