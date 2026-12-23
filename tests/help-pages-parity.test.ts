import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const HELP = path.join(ROOT, 'public', 'help');
const ZH = path.join(HELP, 'zh');
const NEW_PAGES = [
  'no-sound.html',
  'screen-pushed-up.html',
  'leaderboard.html',
  'whats-new-1-0-1.html',
  'crates-explained.html',
];

function listHtml(dir: string, prefix = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === '.DS_Store') continue;
    const full = path.join(dir, entry);
    const rel = prefix ? `${prefix}/${entry}` : entry;
    if (statSync(full).isDirectory()) {
      if (dir === HELP && entry === 'zh') continue;
      out.push(...listHtml(full, rel));
    } else if (entry.endsWith('.html')) {
      out.push(rel);
    }
  }
  return out.sort();
}

function articleHtml(file: string): string {
  const html = readFileSync(file, 'utf8');
  const start = html.indexOf('<article');
  const end = html.indexOf('</article>', start);
  expect(start, `${file} has an article`).toBeGreaterThan(-1);
  expect(end, `${file} closes its article`).toBeGreaterThan(start);
  return html.slice(start, end);
}

function helpLinks(file: string, pageRel: string, all: Set<string>): string[] {
  const base = path.posix.dirname(pageRel);
  const targets = new Set<string>();
  for (const match of articleHtml(file).matchAll(/href="([^"]+\.html)"/g)) {
    const href = match[1];
    if (/^(?:[a-z]+:)?\/\//i.test(href)) continue;
    const rel = path.posix.normalize(path.posix.join(base, href)).replace(/^zh\//, '');
    if (all.has(rel)) targets.add(rel);
  }
  return [...targets].sort();
}

describe('Static help page EN and ZH parity', () => {
  const enFiles = listHtml(HELP);
  const zhFiles = listHtml(ZH);
  const enSet = new Set(enFiles);

  it('has the same file count and the same file names in EN and ZH', () => {
    expect(zhFiles).toEqual(enFiles);
    expect(enFiles.length).toBe(zhFiles.length);
    expect(enFiles.length).toBe(26);
    for (const page of NEW_PAGES) {
      expect(enFiles).toContain(page);
      expect(zhFiles).toContain(page);
    }
  });

  it('has matching article links in every EN and ZH pair, and every link resolves', () => {
    for (const page of enFiles) {
      const enFile = path.join(HELP, page);
      const zhFile = path.join(ZH, page);
      const enLinks = helpLinks(enFile, page, enSet);
      const zhLinks = helpLinks(zhFile, `zh/${page}`, enSet);
      expect(zhLinks, `${page} links match`).toEqual(enLinks);
      for (const target of enLinks) {
        expect(enSet.has(target), `${page} link ${target} exists`).toBe(true);
      }
    }
  });

  it('lists every content page from both help homes', () => {
    const content = enFiles.filter((f) => f !== 'index.html');
    for (const home of [
      { file: path.join(HELP, 'index.html'), rel: 'index.html' },
      { file: path.join(ZH, 'index.html'), rel: 'zh/index.html' },
    ]) {
      const links = new Set(helpLinks(home.file, home.rel, enSet));
      for (const page of content) {
        expect(links.has(page), `${home.rel} lists ${page}`).toBe(true);
      }
    }
  });

  it('never contains the banned strings, and keeps the contact token literal', () => {
    for (const file of [...enFiles.map((f) => path.join(HELP, f)), ...zhFiles.map((f) => path.join(ZH, f))]) {
      const html = readFileSync(file, 'utf8');
      expect(html, `${file} has no 真实概率`).not.toContain('真实概率');
      expect(html, `${file} has no 无尽模式`).not.toContain('无尽模式');
      expect(html, `${file} has no stale slower claim`).not.toMatch(/makes the game slower|让游戏变慢|会让游戏变慢|可以让游戏变慢/);
    }
    for (const page of ['no-sound.html', 'screen-pushed-up.html']) {
      for (const file of [path.join(HELP, page), path.join(ZH, page)]) {
        expect(readFileSync(file, 'utf8'), `${file} keeps {{CONTACT_EMAIL}}`).toContain('{{CONTACT_EMAIL}}');
      }
    }
  });
});
