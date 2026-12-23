#!/usr/bin/env node
/**
 * Fill the two legal values in `legal-tokens.json` from the command line.
 *
 * Usage:
 *   npm run legal:fill -- --email <address> --law "<governing law text>"
 *   node scripts/fill-legal-tokens.mjs --email <address> --law "<text>"
 *
 * The script:
 * - reads the existing `legal-tokens.json` and keeps every other key and its order,
 * - writes only CONTACT_EMAIL and GOVERNING_LAW,
 * - refuses to run if either flag is missing or empty, if the email is not a
 *   plain email, or if a value contains `{{` or `}}`,
 * - prints the two values it wrote,
 * - runs the same check as `npm run release:check` and prints the result,
 * - exits 0 only when that check passes.
 *
 * Test helper: `--root <dir>` fills `<dir>/legal-tokens.json` and scans
 * `<dir>/dist` with `scripts/check-release-strings.mjs --dir` (no rebuild).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LEGAL_TOKENS_FILE = 'legal-tokens.json';
export const EMAIL_RE = /^[^\s@<>{}]+@[^\s@<>{}]+\.[^\s@<>{}]+$/;
const PLACEHOLDER_DOMAINS = new Set(['example.com', 'example.org', 'example.net']);
const PLACEHOLDER_LOCAL_PARTS = new Set(['test', 'example']);
// A template note: text that starts with "the " and ends with " you choose".
const TEMPLATE_NOTE_RE = /^the [\s\S]* you choose$/i;

const USAGE = 'Usage: npm run legal:fill -- --email <address> --law "<governing law text>"';

function fail(message, code = 2) {
  console.error(`legal:fill FAILED: ${message}`);
  process.exit(code);
}

function parseArgs(argv) {
  const out = { email: undefined, law: undefined, root: undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const names = ['--email', '--law', '--root'];
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (!names.includes(name)) fail(`unknown argument: ${arg}\n${USAGE}`);
    const value = eq === -1 ? argv[++i] : arg.slice(eq + 1);
    if (value === undefined) fail(`${name} needs a value.\n${USAGE}`);
    out[name.slice(2)] = value;
  }
  return out;
}

function validate({ email, law }) {
  if (email === undefined) fail(`missing --email.\n${USAGE}`);
  if (law === undefined) fail(`missing --law.\n${USAGE}`);
  const cleanEmail = email.trim();
  const cleanLaw = law.trim();
  if (!cleanEmail) fail('--email is empty.');
  if (!cleanLaw) fail('--law is empty.');
  for (const [flag, value] of [['--email', cleanEmail], ['--law', cleanLaw]]) {
    if (value.includes('{{') || value.includes('}}')) {
      fail(`${flag} must not contain {{ or }}. Remove the braces and write your real value.`);
    }
    if (/[<>]/.test(value)) {
      fail(`${flag} must not contain < or >. Remove the brackets and write your real value.`);
    }
    if (TEMPLATE_NOTE_RE.test(value)) {
      fail(
        `${flag} looks like a template note: ${JSON.stringify(value)}. ` +
          'Do not paste the text from the instruction. Write the real value you choose.',
      );
    }
  }
  if (!EMAIL_RE.test(cleanEmail)) {
    fail(`--email is not a plain email address: ${JSON.stringify(cleanEmail)}`);
  }
  const lowerEmail = cleanEmail.toLowerCase();
  const [localPart, domain] = lowerEmail.split('@');
  if (PLACEHOLDER_DOMAINS.has(domain)) {
    fail(
      `--email uses the placeholder domain ${domain}. ` +
        'Write the real support email address that you own and read.',
    );
  }
  if (PLACEHOLDER_LOCAL_PARTS.has(localPart) || lowerEmail.startsWith('support@example')) {
    fail(
      `--email looks like a placeholder address: ${JSON.stringify(cleanEmail)}. ` +
        'Write the real support email address that you own and read.',
    );
  }
  return { email: cleanEmail, law: cleanLaw };
}

const args = parseArgs(process.argv.slice(2));
const { email, law } = validate(args);
const root = args.root ? path.resolve(process.cwd(), args.root) : ROOT;
const file = path.join(root, LEGAL_TOKENS_FILE);

if (!existsSync(file)) fail(`${LEGAL_TOKENS_FILE} not found in ${root}.`, 1);

let data;
try {
  data = JSON.parse(readFileSync(file, 'utf8'));
} catch (error) {
  fail(`${LEGAL_TOKENS_FILE} is not valid JSON: ${error.message}`, 1);
}
if (!data || typeof data !== 'object' || Array.isArray(data)) {
  fail(`${LEGAL_TOKENS_FILE} must hold a JSON object.`, 1);
}

// Keep every key and its order. Replace the two values in place; add a key only if it is missing.
const next = {};
for (const [key, value] of Object.entries(data)) {
  if (key === 'CONTACT_EMAIL') next[key] = email;
  else if (key === 'GOVERNING_LAW') next[key] = law;
  else next[key] = value;
}
if (!('CONTACT_EMAIL' in next)) next.CONTACT_EMAIL = email;
if (!('GOVERNING_LAW' in next)) next.GOVERNING_LAW = law;

writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);

console.log(`Wrote CONTACT_EMAIL = ${email}`);
console.log(`Wrote GOVERNING_LAW = ${law}`);

const checkScript = path.join(ROOT, 'scripts', 'check-release-strings.mjs');
const checkArgs = args.root ? ['--dir', path.join(root, 'dist')] : [];
const check = spawnSync(process.execPath, [checkScript, ...checkArgs], {
  cwd: root,
  env: { ...process.env, VITE_DEV_TOOLS: '0' },
  encoding: 'utf8',
});
if (check.error) fail(`could not run release:check: ${check.error.message}`, 1);
if (check.stdout) process.stdout.write(check.stdout);
if (check.stderr) process.stderr.write(check.stderr);

if (check.status !== 0) {
  console.error('legal:fill: values were written, but the release check still fails on the matches above.');
  process.exit(check.status ?? 1);
}
console.log('legal:fill PASSED: values written and the release check passed.');
