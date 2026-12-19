import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const css = read('src/style.css');
const index = read('index.html');

function ruleBlocks(source: string, selectorNeedle: string): string[] {
  const escaped = selectorNeedle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`${escaped}\\s*\\{[^}]*\\}`, 'g');
  return source.match(re) ?? [];
}

describe('Simplified Chinese release fixes', () => {
  it('hides every English season mission line when the page language is Chinese', () => {
    const zhPrefix = "html[lang^='zh']";
    for (const selector of [
      '.season-missions__title-en',
      '#season-missions-badge-en',
      '#season-missions-desc-en',
      '#season-missions-grace-badge-en',
      '#season-missions-grace-desc-en',
      '#season-mission-grace-claim-en',
      '#season-missions-earned-en',
      '#season-missions-badge-state-en',
      '#season-mission-claim-en',
      '.season-mission-row__label-en',
      '.season-mission-row__done-en',
      '.season-archive__en',
    ]) {
      expect(css).toContain(`${zhPrefix} ${selector},`);
    }
    const rule = css.match(/html\[lang\^='zh'\] \.season-tier__points-en,[\s\S]*?\{\s*display:\s*none !important;\s*\}/);
    expect(rule).not.toBeNull();
    expect(rule![0]).toContain(".season-mission-row__label-en");
    expect(rule![0]).toContain(".season-mission-row__done-en");
  });

  it('hides paired English UGC spans and marks every static Change name English label', () => {
    expect(css).toMatch(/html\[lang\^='zh'\] \.i18n-en,\s*html\[lang\^='zh'\] \.ugc-en\s*\{\s*display:\s*none !important;\s*\}/);
    expect(index).toMatch(/id="name-dialog-title"[^>]*><span class="i18n-en">Change name<\/span>/);
    expect(index).toContain('<span class="i18n-en">Shown on the leaderboard. 12 characters max.</span>');
    expect(index).toContain('<span class="i18n-en">Save</span>');
    expect(index).toContain('<span class="i18n-en">Cancel</span>');
    expect(index).toContain('<span class="i18n-en">Name options</span>');
    expect(index).toContain('<span class="i18n-en">Report</span>');
    expect(index).toContain('<span class="i18n-en">Block</span>');
    expect(index).toMatch(/id="btn-board-rename"[^>]*><span class="i18n-en">Change name<\/span>/);
    expect(index).toMatch(/id="btn-name-required"[^>]*><span class="i18n-en">Change name<\/span>/);
  });

  it('keeps the leaderboard tabs on one row and fits the footer on short phones', () => {
    const tabs = ruleBlocks(css, '.board-tabs').find((block) => block.includes('grid-template-columns'));
    expect(tabs).toBeDefined();
    expect(tabs).toContain('grid-template-columns: repeat(4, minmax(0, 1fr));');
    const short = css.match(/@media \(max-width: 640px\) and \(max-height: 700px\)\s*\{([\s\S]*?)\n\}/);
    expect(short).not.toBeNull();
    expect(short![1]).toMatch(/\.card--board\s*\{[^}]*gap:\s*var\(--s2\)/);
  });

  it('serves the saved language on all three static legal pages with a working switch', () => {
    for (const page of ['public/support.html', 'public/privacy.html', 'public/terms.html']) {
      const html = read(page);
      expect(html).toMatch(/<html lang="en">/);
      expect(html).toContain('<article id="en" lang="en">');
      expect(html).toContain('<article id="zh-hans" lang="zh-Hans">');
      expect(html).toContain('data-title-en=');
      expect(html).toContain('data-title-zh=');
      expect(html).toContain("localStorage.getItem('nd.lang')");
      expect(html).toContain("location.hash === '#zh-hans'");
      expect(html).toContain("location.hash === '#en'");
      expect(html).toContain('articles[i].hidden = articles[i].id !== show');
      expect(html).toContain("el.hidden = (el.getAttribute('lang') === 'zh-Hans') !== zh");
      expect(html).toContain('href="#en" lang="en"');
      expect(html).toContain('href="#zh-hans" lang="zh-Hans"');
      expect(html).toContain('[hidden] { display: none !important; }');
      expect(html).toContain('{{CONTACT_EMAIL}}');
      expect(html).toContain('{{GOVERNING_LAW}}');
    }
  });
});
