/**
 * Legal page templating and release guard.
 *
 * Source pages `public/privacy.html` and `public/terms.html` keep two tokens:
 * `{{CONTACT_EMAIL}}` and `{{GOVERNING_LAW}}`.
 *
 * The values come from ONE file at the repo root: `legal.config.json`.
 * - Normal `npm run build` replaces tokens when the config has real values.
 *   If the config still holds placeholders, the normal site build keeps them
 *   and still succeeds so site deploys are not blocked.
 * - `npm run build:release` (Vite mode `release`) fails loudly if either token
 *   remains in the generated pages.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const LEGAL_CONFIG_FILENAME = 'legal.config.json';
export const LEGAL_PAGES = ['privacy.html', 'terms.html'];
export const LEGAL_TOKENS = Object.freeze({
  contactEmail: '{{CONTACT_EMAIL}}',
  governingLaw: '{{GOVERNING_LAW}}',
});

const ANY_TOKEN = /\{\{[A-Z0-9_]+\}\}/;

/** Load and validate legal.config.json from the repo root. */
export function loadLegalConfig(root = process.cwd()) {
  const full = path.resolve(root, LEGAL_CONFIG_FILENAME);
  if (!existsSync(full)) {
    throw new Error(`Missing ${LEGAL_CONFIG_FILENAME} at the repo root.`);
  }
  let data;
  try {
    data = JSON.parse(readFileSync(full, 'utf8'));
  } catch (err) {
    throw new Error(`Cannot parse ${LEGAL_CONFIG_FILENAME}: ${err.message}`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${LEGAL_CONFIG_FILENAME} must be a JSON object.`);
  }
  const config = {};
  for (const key of Object.keys(LEGAL_TOKENS)) {
    const value = typeof data[key] === 'string' ? data[key].trim() : '';
    if (!value) {
      throw new Error(`${LEGAL_CONFIG_FILENAME} must set "${key}" to a non-empty string.`);
    }
    config[key] = value;
  }
  return config;
}

/** True when a config value is still a placeholder or empty. */
export function isPlaceholderValue(value) {
  const clean = String(value ?? '').trim();
  return clean === '' || ANY_TOKEN.test(clean);
}

/** Fill the legal tokens from config. Unfilled values stay as tokens. */
export function renderLegalPage(text, config) {
  let out = String(text);
  for (const [key, token] of Object.entries(LEGAL_TOKENS)) {
    const value = isPlaceholderValue(config?.[key]) ? token : String(config[key]).trim();
    out = out.split(token).join(value);
  }
  return out;
}

/** Tokens still present in a generated legal page. */
export function legalPlaceholdersRemaining(text) {
  return Object.values(LEGAL_TOKENS).filter((token) => String(text).includes(token));
}

/** Render dist/privacy.html and dist/terms.html from the source templates. */
export function writeRenderedLegalPages(root, outDir, config) {
  const dir = path.isAbsolute(outDir) ? outDir : path.resolve(root, outDir);
  const rendered = new Map();
  for (const file of LEGAL_PAGES) {
    const dest = path.join(dir, file);
    if (!existsSync(dest)) {
      throw new Error(`Legal page missing from build output: ${file}`);
    }
    const html = renderLegalPage(readFileSync(dest, 'utf8'), config);
    writeFileSync(dest, html);
    rendered.set(file, html);
  }
  return rendered;
}

/** Error lines for a release build when legal placeholders remain. */
export function releaseProblems(rendered) {
  const problems = [];
  for (const [file, html] of rendered) {
    for (const token of legalPlaceholdersRemaining(html)) {
      problems.push(`${file} still contains ${token}`);
    }
  }
  return problems;
}

/** Vite plugin: serve rendered pages in dev, render dist pages on build. */
export function legalPagesPlugin() {
  let root = process.cwd();
  let outDir = 'dist';
  let mode = 'production';
  return {
    name: 'neon-dodge-legal-pages',
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
      mode = config.mode;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = new URL(req.url || '/', 'http://localhost').pathname;
        const file =
          urlPath === '/privacy' || urlPath === '/privacy.html'
            ? 'privacy.html'
            : urlPath === '/terms' || urlPath === '/terms.html'
              ? 'terms.html'
              : null;
        if (!file) return next();
        const src = path.join(root, 'public', file);
        if (!existsSync(src)) return next();
        try {
          const config = loadLegalConfig(root);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(renderLegalPage(readFileSync(src, 'utf8'), config));
        } catch (err) {
          next(err);
        }
      });
    },
    closeBundle() {
      const config = loadLegalConfig(root);
      const rendered = writeRenderedLegalPages(root, outDir, config);
      if (mode !== 'release') return;
      const problems = releaseProblems(rendered);
      if (problems.length > 0) {
        this.error(
          'Legal placeholders remain in this App Store release build:\n' +
            problems.map((line) => `  - ${line}`).join('\n') +
            `\nSet contactEmail and governingLaw in ${LEGAL_CONFIG_FILENAME} before running npm run build:release.`,
        );
      }
    },
  };
}
