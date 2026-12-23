#!/usr/bin/env node
/**
 * Patch the generated Xcode project so the App Store build is iPhone-only.
 *
 * Sets every `TARGETED_DEVICE_FAMILY = ...;` build setting in
 * `ios/App/App.xcodeproj/project.pbxproj` to `TARGETED_DEVICE_FAMILY = 1;`.
 * Exits 1 when the file has no such setting, or when a value is still not 1.
 * Pure Node, no extra dependencies.
 *
 * Usage:
 *   node scripts/patch-ios-device-family.mjs [path/to/project.pbxproj]
 *   node scripts/patch-ios-device-family.mjs --file path/to/project.pbxproj
 *
 * Default path: ios/App/App.xcodeproj/project.pbxproj
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_PBXPROJ = path.join('ios', 'App', 'App.xcodeproj', 'project.pbxproj');

/** Match one assignment, quoted or not, with any value made of digits and commas. */
const ASSIGN_RE = /TARGETED_DEVICE_FAMILY\s*=\s*["']?[0-9][0-9,\s]*["']?\s*;/g;
/** Read back every assignment value for the final check (same shape as ios-precheck.mjs). */
const VALUE_RE = /TARGETED_DEVICE_FAMILY\s*=\s*["']?([0-9][0-9,]*)/g;

export function deviceFamilyValues(text) {
  return [...text.matchAll(VALUE_RE)].map((match) => match[1]);
}

/**
 * Return the patched text. Does not write files.
 * Throws when the text has no TARGETED_DEVICE_FAMILY assignment, or when a
 * value is still not 1 after the patch.
 */
export function patchDeviceFamily(text) {
  const found = deviceFamilyValues(text);
  if (found.length === 0) {
    throw new Error('No TARGETED_DEVICE_FAMILY setting found. The Xcode project is not patched.');
  }
  const patched = text.replace(ASSIGN_RE, 'TARGETED_DEVICE_FAMILY = 1;');
  const after = deviceFamilyValues(patched);
  const bad = [...new Set(after.filter((value) => value !== '1'))];
  if (after.length === 0) {
    throw new Error('The patch left no TARGETED_DEVICE_FAMILY setting. The Xcode project is not patched.');
  }
  if (bad.length > 0) {
    throw new Error(
      `TARGETED_DEVICE_FAMILY is still "${bad.join('", "')}" after the patch. It must be 1 (iPhone-only).`,
    );
  }
  return patched;
}

function parseArgs(argv) {
  let file = null;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--file') {
      file = argv[++i];
      if (!file) throw new Error('--file needs a path.');
    } else if (arg.startsWith('--file=')) {
      file = arg.slice('--file='.length);
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown argument: ${arg}`);
    } else if (file === null) {
      file = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { file: file ?? DEFAULT_PBXPROJ };
}

function main() {
  try {
    const { file } = parseArgs(process.argv.slice(2));
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch (error) {
      throw new Error(`Cannot read ${file}: ${error.message}`);
    }
    const patched = patchDeviceFamily(text);
    writeFileSync(file, patched);
    console.log(`PATCHED: TARGETED_DEVICE_FAMILY = 1 in ${file}`);
    return 0;
  } catch (error) {
    console.error(`IOS DEVICE FAMILY PATCH FAILED: ${error.message}`);
    return 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) process.exit(main());
