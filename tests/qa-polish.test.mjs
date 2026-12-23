import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');
const privacy = read('public/privacy.html');
const terms = read('public/terms.html');
const privacyText = privacy.replace(/\s+/g, ' ');
const termsText = terms.replace(/\s+/g, ' ');
const css = read('src/style.css');
const appStore = read('docs/APP-STORE.md');
const hosting = read('HOSTING.md');
const readme = read('README.md');
const wrangler = read('hosting/wrangler.toml');

function assertBilingualLegalPage(html, name) {
  assert.match(html, /<html lang="en">/, `${name} declares English as the page language`);
  assert.match(html, /<article id="en" lang="en">/, `${name} marks the English body with lang="en"`);
  assert.match(html, /<article id="zh-hans" lang="zh-Hans">/, `${name} marks the Simplified Chinese body with lang="zh-Hans"`);
  assert.equal((html.match(/<article\b/g) || []).length, 2, `${name} has one article per language`);
  assert.equal((html.match(/<\/article>/g) || []).length, 2, `${name} closes both language articles`);
  assert.match(html, /Last updated: December 15, 2026/, `${name} shows the English last-updated date`);
  assert.match(html, /最后更新：2026年12月15日/, `${name} shows the Chinese last-updated date`);
  assert.match(html, /class="summary" lang="en"><strong>In one line:<\/strong>/, `${name} has a one-line English summary at the top`);
  assert.match(html, /class="summary" lang="zh-Hans"><strong>简要说明：<\/strong>/, `${name} has a one-line Chinese summary at the top`);
  assert.match(html, /href="\.\/"/, `${name} links back to the game`);
  assert.ok(html.includes('{{CONTACT_EMAIL}}'), `${name} keeps the CONTACT_EMAIL placeholder`);
  assert.ok(html.includes('{{GOVERNING_LAW}}'), `${name} keeps the GOVERNING_LAW placeholder`);
  assert.ok((html.match(/\{\{CONTACT_EMAIL\}\}/g) || []).length >= 2, `${name} uses the contact placeholder in both languages`);
  assert.ok((html.match(/\{\{GOVERNING_LAW\}\}/g) || []).length >= 2, `${name} uses the governing-law placeholder in both languages`);
}

test('privacy.html has the full bilingual policy with summary, date and placeholders', () => {
  assertBilingualLegalPage(privacy, 'privacy.html');
  assert.match(privacy, /<title>NEON DODGE — Privacy Policy<\/title>/);
  assert.match(privacy, /href="\.\/terms\.html"/);
  // Plain-language facts required for the live policy.
  for (const fact of [
    /no accounts/i,
    /没有账号/,
    /random player ID/i,
    /随机玩家 ID/,
    /IP address/i,
    /IP 地址/,
    /reported nickname/i,
    /被举报的昵称/,
    /advertising|ads/i,
    /tracking|trackers/i,
    /analytics/i,
    /数据分析/,
    /sell or rent|sell/i,
    /出售或出租/,
    /under 13/i,
    /未满 13 岁/,
    /parent or guardian/i,
    /父母或监护人/,
  ]) {
    assert.match(privacyText, fact, `privacy.html states ${fact}`);
  }
});

test('terms.html has the full bilingual terms and children note with placeholders', () => {
  assertBilingualLegalPage(terms, 'terms.html');
  assert.match(terms, /<title>NEON DODGE — Terms of Service &amp; Children’s Note<\/title>/);
  assert.match(terms, /href="\.\/privacy\.html"/);
  for (const fact of [
    /SPARKS/,
    /odds for each crate are shown in the game/i,
    /概率已在游戏内显示/,
    /no real-money purchases/i,
    /没有真钱购买/,
    /nickname, score or match result/i,
    /昵称、分数或比赛结果/,
    /random player ID/i,
    /随机玩家 ID/,
    /reported nickname, game mode and day/i,
    /被举报的昵称、游戏模式和日期/,
    /under 13/i,
    /未满 13 岁的儿童/,
    /parent or legal guardian/i,
    /父母或法定监护人/,
  ]) {
    assert.match(termsText, fact, `terms.html states ${fact}`);
  }
});

test('terms describe REPORT as name, mode and day with no reason field', () => {
  assert.doesNotMatch(termsText, /optional reason/i);
  assert.doesNotMatch(termsText, /可选原因/);
});

test('shop layout keeps a scrollable card, a visible grid and a non-overlapping side panel', () => {
  // The shop card must scroll as a whole when its content is taller than the screen.
  assert.match(css, /\.card--shop\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(css, /\.card--shop\s*\{[^}]*touch-action:\s*pan-y/);

  // The body and grid must not shrink to zero; keep a usable minimum grid height.
  assert.match(css, /\.shop-body\s*\{[^}]*flex:\s*0 0 auto/);
  assert.match(css, /\.shop-grid-wrap\s*\{[^}]*min-height:\s*160px/);

  // Phone widths: a fixed, visible grid height and stacked side layout on narrow screens.
  const phoneBlock = css.slice(css.indexOf('@media (max-width: 640px)', css.indexOf('QA: shop layout')));
  assert.match(phoneBlock, /\.shop-grid-wrap\s*\{[^}]*flex:\s*0 0 auto[^}]*height:\s*min\(40vh, 300px\)/);
  const narrowBlock = css.slice(css.indexOf('@media (max-width: 420px)', css.indexOf('QA: shop layout')));
  assert.match(narrowBlock, /\.shop-side\s*\{[^}]*display:\s*grid/);
  assert.match(narrowBlock, /\.btn\.shop-action\s*\{[^}]*grid-column:\s*1 \/ -1/);
  assert.match(narrowBlock, /\.shop-loot-entry__actions\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
});

test('docs give the Cloudflare dashboard steps for the Worker cron trigger', () => {
  assert.match(appStore, /## Worker cron trigger \(Cloudflare dashboard\)/);
  assert.match(appStore, /manifest[^\n]*cannot declare cron triggers|does not accept a `triggers` field/i);
  assert.match(appStore, /Workers & Pages/);
  assert.match(appStore, /Settings → Triggers/);
  assert.match(appStore, /Cron Triggers → Add Cron Trigger/);
  assert.match(appStore, /\*\/10 \* \* \* \*/);
  assert.match(appStore, /Replace `\{\{CONTACT_EMAIL\}\}` and `\{\{GOVERNING_LAW\}\}`/);
  assert.match(hosting, /manifest schema does not accept a `triggers` field/i);
  assert.match(hosting, /docs\/APP-STORE\.md#worker-cron-trigger-cloudflare-dashboard/);
  assert.match(readme, /manifest cannot declare it/);
  assert.match(wrangler, /\[triggers\]\s*crons\s*=\s*\["\*\/10 \* \* \* \*"\]/);
  assert.match(wrangler, /every 10 minutes/i);
});
