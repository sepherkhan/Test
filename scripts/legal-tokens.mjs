/**
 * Legal page token handling.
 *
 * RIGBY fills CONTACT_EMAIL and GOVERNING_LAW once in `legal-tokens.json`.
 * At build time (and in the dev server) the tokens in public/privacy.html,
 * public/terms.html and public/support.html are replaced:
 *
 * - Filled token: the value is inserted.
 * - Empty contact token on privacy/terms: a calm link to ./support.html is shown.
 * - Empty contact token on support: the plain words "the contact address on
 *   this page" / "本页上的联系地址" are shown.
 * - Empty governing-law token: the sentence that contains it is removed.
 *
 * When a token is empty, an invisible HTML comment records it with the raw
 * token text, so `npm run release:check` fails until the token is filled.
 * The page itself never shows raw braces.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LEGAL_TOKENS_FILE = 'legal-tokens.json';
export const LEGAL_PAGES = ['privacy.html', 'terms.html', 'support.html'];
const CLEAN_PAGE_ALIASES = Object.freeze({
  privacy: 'privacy.html',
  terms: 'terms.html',
  support: 'support.html',
});

function escapeHtml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function readLegalTokens(root = ROOT) {
  const file = path.join(root, LEGAL_TOKENS_FILE);
  let raw = {};
  if (existsSync(file)) {
    try {
      raw = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      raw = {};
    }
  }
  const pick = (name) => (typeof raw[name] === 'string' ? raw[name].trim() : '');
  return { CONTACT_EMAIL: pick('CONTACT_EMAIL'), GOVERNING_LAW: pick('GOVERNING_LAW') };
}

function fallbackContact(lang, supportPage, supportHref = './support.html') {
  const zh = lang.toLowerCase().startsWith('zh');
  if (supportPage) return zh ? '本页上的联系地址' : 'the contact address on this page';
  return zh ? `<a href="${supportHref}">支持页面</a>` : `<a href="${supportHref}">our Support page</a>`;
}

function applyContact(chunk, contact, lang, unfilled, supportPage, supportHref, recordUnfilled) {
  return chunk.replace(/<span class="placeholder">\{\{CONTACT_EMAIL\}\}<\/span>|\{\{CONTACT_EMAIL\}\}/g, () => {
    if (contact) return escapeHtml(contact);
    if (recordUnfilled) unfilled.add('CONTACT_EMAIL');
    return fallbackContact(lang, supportPage, supportHref);
  });
}

function listHelpPages(rootDir) {
  const helpDir = path.join(rootDir, 'help');
  if (!existsSync(helpDir)) return [];
  const pages = [];
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir)) {
      if (entry === '.DS_Store') continue;
      const full = path.join(dir, entry);
      const rel = prefix ? `${prefix}/${entry}` : entry;
      const info = statSync(full);
      if (info.isDirectory()) walk(full, rel);
      else if (entry.endsWith('.html')) pages.push(rel);
    }
  };
  walk(helpDir, 'help');
  return pages.sort();
}

function helpPageOptions(rel) {
  const depth = rel.split('/').length - 1;
  return { page: rel, supportHref: `${'../'.repeat(depth)}support.html`, recordUnfilled: false };
}

export function renderLegalPage(html, tokens = readLegalTokens(), options = {}) {
  const contact = tokens.CONTACT_EMAIL ?? '';
  const law = tokens.GOVERNING_LAW ?? '';
  const supportPage = options.page === 'support.html' || /<title>NEON DODGE — Support<\/title>/.test(html);
  const supportHref = options.supportHref ?? './support.html';
  const recordUnfilled = options.recordUnfilled !== false;
  const unfilled = new Set();
  let out = html;

  if (law) {
    out = out.replace(
      /(<(span|p)\b[^>]*data-legal-sentence="governing-law"[^>]*>)([\s\S]*?)(<\/\2>)/g,
      (_match, open, _tag, inner, close) =>
        `${open}${inner.replace(/\{\{GOVERNING_LAW\}\}/g, escapeHtml(law))}${close}`,
    );
  } else {
    out = out.replace(
      /[ \t]*<(span|p)\b[^>]*data-legal-sentence="governing-law"[^>]*>[\s\S]*?<\/\1>[ \t]*\n?/g,
      () => {
        if (recordUnfilled) unfilled.add('GOVERNING_LAW');
        return '';
      },
    );
  }

  out = out.replace(
    /(<article\b[^>]*\blang="([^"]+)"[^>]*>)([\s\S]*?)(<\/article>)/g,
    (_match, open, lang, inner, close) => `${open}${applyContact(inner, contact, lang, unfilled, supportPage, supportHref, recordUnfilled)}${close}`,
  );
  out = applyContact(out, contact, 'en', unfilled, supportPage, supportHref, recordUnfilled);

  if (law) {
    out = out.replace(/\{\{GOVERNING_LAW\}\}/g, escapeHtml(law));
  } else if (out.includes('{{GOVERNING_LAW}}')) {
    out = out.replace(/\s*\{\{GOVERNING_LAW\}\}\s*/g, ' ');
    if (recordUnfilled) unfilled.add('GOVERNING_LAW');
  }

  if (unfilled.size > 0) {
    const markers = [...unfilled]
      .map((name) => `<!-- LEGAL_TOKEN_UNFILLED: {{${name}}} -->`)
      .join('\n    ');
    out = out.replace('</body>', `    ${markers}\n  </body>`);
  }

  return out;
}

/** Vite plugin: transforms legal pages in dev and in build output. */
export function legalTokensPlugin() {
  let root = process.cwd();
  let outDir = 'dist';
  let command = 'build';

  return {
    name: 'neon-dodge-legal-tokens',
    configResolved(config) {
      root = config.root;
      outDir = config.build.outDir;
      command = config.command;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const clean = (req.url || '').split('?')[0].replace(/^\/+|\/+$/g, '');
        const urlPath = LEGAL_PAGES.includes(clean) ? clean : CLEAN_PAGE_ALIASES[clean];
        const isHelpPage = !urlPath && clean.startsWith('help/') && clean.endsWith('.html');
        if (!urlPath && !isHelpPage) return next();
        const rel = urlPath || clean;
        const file = path.join(server.config.root, 'public', rel);
        if (!existsSync(file)) return next();
        const tokens = readLegalTokens(server.config.root);
        const options = urlPath ? { page: urlPath } : helpPageOptions(rel);
        const html = renderLegalPage(readFileSync(file, 'utf8'), tokens, options);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(html);
      });
    },
    closeBundle() {
      if (command !== 'build') return;
      const target = path.isAbsolute(outDir) ? outDir : path.resolve(root, outDir);
      const tokens = readLegalTokens(root);
      for (const page of LEGAL_PAGES) {
        const file = path.join(target, page);
        if (!existsSync(file)) continue;
        writeFileSync(file, renderLegalPage(readFileSync(file, 'utf8'), tokens, { page }));
      }
      for (const rel of listHelpPages(target)) {
        const file = path.join(target, rel);
        writeFileSync(file, renderLegalPage(readFileSync(file, 'utf8'), tokens, helpPageOptions(rel)));
      }
    },
  };
}
