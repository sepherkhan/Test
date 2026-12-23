import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const HELP = path.join(ROOT, 'public', 'help');

function listHtml(dir: string, prefix = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === '.DS_Store') continue;
    const full = path.join(dir, entry);
    const rel = prefix ? `${prefix}/${entry}` : entry;
    if (statSync(full).isDirectory()) out.push(...listHtml(full, rel));
    else if (entry.endsWith('.html')) out.push(rel);
  }
  return out.sort();
}

const BANNED: Array<[string, RegExp]> = [
  ["game's own switch", /game['\u2019]s own switch/i],
  ['Reduce Motion switch', /Reduce Motion[^.<]{0,60}\bswitch\b/i],
  ['separate from the iOS/device/phone setting', /separate from the (?:iOS|device|phone) setting/i],
  ['Calm play and Reduce Motion are in Settings', /Calm play and Reduce Motion are in Settings/i],
  ['Reduce Motion is (also) in the settings', /Reduce Motion (?:is also )?in (?:the )?settings/i],
  ['Settings: Calm play and Reduce Motion', /Settings:\s*Calm play and Reduce Motion/i],
  ['Settings has Calm play and Reduce Motion', /Settings has Calm play and Reduce Motion/i],
  ['Reduce Motion is on in (game) settings', /Reduce Motion is on in (?:the )?(?:game )?settings/i],
  ['Calm play or Reduce Motion in game settings', /Calm play or Reduce Motion is on in the game settings/i],
  ['Chinese: own switch', /游戏自己的开关/],
  ['Chinese: two switches', /两个开关/],
  ['Chinese: separate switch', /(?<!没有)单独的开关/],
  ['Chinese: Reduce Motion is in settings', /设置里(?:也)?有(?:平静模式和)?减少动态效果/],
  ['Chinese: Reduce Motion switch in settings', /由设置里的减少动态效果开关控制|还有减少动态效果|打开减少动态效果/],
  ['Chinese: separate from iOS setting', /和 iOS 的设置/],
];

describe('Help pages tell the truth about Reduce Motion', () => {
  const files = listHtml(HELP);

  it('has no help page that calls Reduce Motion an in-game switch or separate from the phone setting', () => {
    for (const rel of files) {
      const html = readFileSync(path.join(HELP, rel), 'utf8');
      for (const [name, pattern] of BANNED) {
        expect(html, `public/help/${rel}: ${name}`).not.toMatch(pattern);
      }
    }
  });

  it('every help article that mentions Reduce Motion says it follows the phone setting', () => {
    for (const rel of files) {
      const html = readFileSync(path.join(HELP, rel), 'utf8');
      const start = html.indexOf('<article');
      const end = html.indexOf('</article>', start);
      if (start < 0 || end < 0) continue;
      const article = html.slice(start, end);
      if (/Reduce Motion/i.test(article)) {
        expect(article, `public/help/${rel}: has phone setting`).toMatch(/phone/i);
      }
      if (/减少动态效果/.test(article)) {
        expect(article, `public/help/${rel}: has 手机`).toContain('手机');
      }
    }
  });
});
