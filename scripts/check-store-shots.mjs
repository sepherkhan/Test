#!/usr/bin/env node
/**
 * Store screenshot guard.
 *
 * Checks the 20 release PNGs in store/screenshots-final/ against
 * docs/store-screenshots-upload-1.0.1.md.
 *
 * Fails when a file is missing, has the wrong pixel size, does not match its
 * documented SHA-256, or when the slot sets slot-01 to slot-10 are incomplete
 * or duplicated.
 *
 * Usage:
 *   npm run store:shots:check
 *   node scripts/check-store-shots.mjs
 *   node scripts/check-store-shots.mjs --root <repo-root>
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(SCRIPT_DIR, '..');
const SHOTS_REL = ['store', 'screenshots-final'];
const DOC_REL = ['docs', 'store-screenshots-upload-1.0.1.md'];
const SHOTS_LABEL = SHOTS_REL.join('/');
const DOC_LABEL = DOC_REL.join('/');
const SLOTS = Array.from({ length: 10 }, (_, i) => `slot-${String(i + 1).padStart(2, '0')}`);
const KIND_SPECS = {
  phone: { width: 1320, height: 2868, label: 'phone' },
  ipad: { width: 2048, height: 2732, label: 'iPad' },
};
const EXPECTED_FILES = SLOTS.flatMap((slot) =>
  Object.keys(KIND_SPECS).map((kind) => `${slot}-${kind}.png`),
);
const EXPECTED_SET = new Set(EXPECTED_FILES);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function parseArgs(argv) {
  let root = DEFAULT_ROOT;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--root') {
      const value = argv[++i];
      if (!value) throw new Error('--root needs a directory path.');
      root = path.resolve(process.cwd(), value);
    } else if (arg.startsWith('--root=')) {
      const value = arg.slice('--root='.length);
      if (!value) throw new Error('--root needs a directory path.');
      root = path.resolve(process.cwd(), value);
    } else {
      throw new Error(`Unknown argument: ${arg}. Use --root <repo-root>.`);
    }
  }
  return { root };
}

function readPngDimensions(buffer) {
  if (buffer.length < 33 || !buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (buffer.toString('latin1', 12, 16) !== 'IHDR') return null;
  if (buffer.readUInt32BE(8) !== 13) return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function extractSection(doc, heading) {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = doc.search(new RegExp(`^##\\s+${escaped}\\s*$`, 'm'));
  if (start < 0) return null;
  const from = doc.slice(start);
  const newline = from.indexOf('\n');
  const body = newline >= 0 ? from.slice(newline + 1) : '';
  const next = body.search(/^##\s+/m);
  return next >= 0 ? body.slice(0, next) : body;
}

function parseDocHashes(doc, errors) {
  const rows = new Map();
  const rowPattern =
    /^\|\s*`([^`]+)`\s*\|\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|\s*`([0-9a-fA-F]{64})`\s*\|\s*$/;

  for (const line of doc.split(/\r?\n/)) {
    const match = line.match(rowPattern);
    if (!match) continue;
    const [, file, sizeCell, bytesCell, hash] = match;
    if (!EXPECTED_SET.has(file)) {
      errors.push(`${DOC_LABEL}: unexpected SHA-256 row "${file}"; only the 20 slot files are allowed.`);
      continue;
    }
    if (rows.has(file)) {
      errors.push(`${DOC_LABEL}: duplicate SHA-256 row for ${file}.`);
      continue;
    }

    const sizeMatch = sizeCell.match(/^(\d+)\s*[×x]\s*(\d+)$/);
    const listedSize = sizeMatch
      ? { width: Number(sizeMatch[1]), height: Number(sizeMatch[2]) }
      : null;
    const bytesText = bytesCell.replace(/,/g, '').trim();
    const listedBytes = /^\d+$/.test(bytesText) ? Number(bytesText) : null;
    if (!listedSize) {
      errors.push(`${DOC_LABEL}: ${file} has an invalid pixel size entry "${sizeCell}".`);
    }
    if (listedBytes === null) {
      errors.push(`${DOC_LABEL}: ${file} has an invalid file size entry "${bytesCell}".`);
    }
    rows.set(file, { hash: hash.toLowerCase(), size: listedSize, bytes: listedBytes });
  }

  for (const file of EXPECTED_FILES) {
    if (!rows.has(file)) errors.push(`${DOC_LABEL}: missing SHA-256 row for ${file}.`);
  }
  return rows;
}

function parseDocSlots(doc, errors) {
  const section = extractSection(doc, 'Slots and destinations');
  if (section === null) {
    errors.push(`${DOC_LABEL}: missing "## Slots and destinations" section.`);
    return;
  }

  const counts = new Map();
  const filePattern = /(?<![A-Za-z0-9-])(slot-\d+-(?:phone|ipad)\.png)(?![A-Za-z0-9-])/g;
  for (const match of section.matchAll(filePattern)) {
    const file = match[1];
    if (!EXPECTED_SET.has(file)) {
      errors.push(`${DOC_LABEL}: slots table lists unexpected/duplicate slot file ${file}.`);
      continue;
    }
    counts.set(file, (counts.get(file) ?? 0) + 1);
  }

  for (const file of EXPECTED_FILES) {
    const count = counts.get(file) ?? 0;
    if (count === 0) {
      errors.push(`${DOC_LABEL}: slots table does not list ${file} (slot set incomplete).`);
    } else if (count > 1) {
      errors.push(`${DOC_LABEL}: slots table lists ${file} ${count} times (duplicate slot).`);
    }
  }
}

export function checkStoreShots({ root = DEFAULT_ROOT } = {}) {
  const rootAbs = path.resolve(root);
  const shotsAbs = path.join(rootAbs, ...SHOTS_REL);
  const docAbs = path.join(rootAbs, ...DOC_REL);
  const errors = [];

  let doc = null;
  if (!existsSync(docAbs)) {
    errors.push(`${DOC_LABEL}: missing file.`);
  } else {
    try {
      doc = readFileSync(docAbs, 'utf8');
    } catch (err) {
      errors.push(`${DOC_LABEL}: cannot read file (${err.message}).`);
    }
  }

  let hashRows = new Map();
  if (doc !== null) {
    hashRows = parseDocHashes(doc, errors);
    parseDocSlots(doc, errors);
  }

  if (!existsSync(shotsAbs) || !statSync(shotsAbs).isDirectory()) {
    errors.push(`${SHOTS_LABEL}/: missing directory.`);
  } else {
    const entries = readdirSync(shotsAbs, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.png$/i.test(entry.name))
      .map((entry) => entry.name);
    const actualSet = new Set(entries);

    for (const file of EXPECTED_FILES) {
      if (!actualSet.has(file)) {
        const wrongCase = entries.find((name) => name.toLowerCase() === file.toLowerCase());
        if (wrongCase) {
          errors.push(`${file}: missing (found differently cased "${wrongCase}").`);
        } else {
          errors.push(`${file}: missing from ${SHOTS_LABEL}/.`);
        }
        continue;
      }

      const fullPath = path.join(shotsAbs, file);
      let buffer;
      try {
        buffer = readFileSync(fullPath);
      } catch (err) {
        errors.push(`${file}: cannot read file (${err.message}).`);
        continue;
      }

      const kind = file.endsWith('-ipad.png') ? 'ipad' : 'phone';
      const spec = KIND_SPECS[kind];
      const dimensions = readPngDimensions(buffer);
      if (!dimensions) {
        errors.push(`${file}: not a valid PNG file (missing PNG/IHDR header).`);
      } else if (dimensions.width !== spec.width || dimensions.height !== spec.height) {
        const portraitNote = dimensions.height > dimensions.width ? '' : ' (not portrait)';
        errors.push(
          `${file}: wrong pixel size ${dimensions.width}x${dimensions.height}${portraitNote}; ` +
            `${spec.label} must be ${spec.width}x${spec.height} portrait.`,
        );
      }

      const actualHash = createHash('sha256').update(buffer).digest('hex');
      const row = hashRows.get(file);
      if (row) {
        if (actualHash !== row.hash) {
          errors.push(
            `${file}: SHA-256 mismatch; file is ${actualHash}, ${DOC_LABEL} says ${row.hash}.`,
          );
        }
        if (row.bytes !== null && row.bytes !== buffer.length) {
          errors.push(
            `${file}: doc file size ${row.bytes} bytes does not match actual ${buffer.length} bytes.`,
          );
        }
        if (
          dimensions &&
          row.size &&
          (row.size.width !== dimensions.width || row.size.height !== dimensions.height)
        ) {
          errors.push(
            `${file}: doc pixel size ${row.size.width}x${row.size.height} does not match ` +
              `actual ${dimensions.width}x${dimensions.height}.`,
          );
        }
      }
    }

    const extras = entries.filter((name) => !EXPECTED_SET.has(name)).sort();
    for (const name of extras) {
      const slot = name.match(/^slot-(\d+)/i);
      const kind = name.match(/-(phone|ipad)/i);
      if (slot && kind) {
        const slotNumber = Number(slot[1]);
        const canonical = `slot-${String(slotNumber).padStart(2, '0')}-${kind[1].toLowerCase()}.png`;
        if (slotNumber >= 1 && slotNumber <= 10 && EXPECTED_SET.has(canonical)) {
          if (actualSet.has(canonical)) {
            errors.push(
              `${name}: duplicate slot file for ${canonical}; each slot may appear once in ` +
                'the phone set and once in the iPad set.',
            );
          } else {
            errors.push(`${name}: invalid slot file name; use ${canonical}.`);
          }
        } else {
          errors.push(`${name}: unexpected slot file; only slot-01 to slot-10 are allowed.`);
        }
      } else {
        errors.push(
          `${name}: unexpected PNG file in ${SHOTS_LABEL}/; only slot-01 to slot-10 phone and ` +
            'iPad files are allowed.',
        );
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

function main() {
  try {
    const { root } = parseArgs(process.argv.slice(2));
    const result = checkStoreShots({ root });
    if (!result.ok) {
      console.error(`STORE SCREENSHOT CHECK FAILED: ${result.errors.length} problem(s):`);
      for (const error of result.errors) console.error(`  - ${error}`);
      process.exit(1);
    }
    console.log(
      'STORE SCREENSHOT CHECK PASSED: 20/20 PNGs present; phone 1320x2868 portrait and iPad ' +
        `2048x2732 portrait; 20/20 SHA-256 values match ${DOC_LABEL}; slot-01 to slot-10 ` +
        'complete and unique in both sets.',
    );
  } catch (err) {
    console.error(`STORE SCREENSHOT CHECK FAILED: ${err.message}`);
    process.exit(1);
  }
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) main();
