import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { t } from '../src/game/strings';

const ROOT = path.resolve(__dirname, '..');
const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const stringsSrc = readFileSync(path.join(ROOT, 'src', 'game', 'strings.ts'), 'utf8');

const EN_KEYS = [
  'help.calmPlay.lowEndMode',
  'help.controls.dragSensitivity',
  'help.basics.spokenEndSummary',
  'help.basics.hazardShapeMarkers',
  'help.cratesAndSparks.collectionSearchAndHelper',
  'help.calmPlay.calmPlayAndReduceMotion',
  'help.saveAndBackup.shareResult',
  'help.saveAndBackup.backupPreview',
];

const EN_VALUES = [
  'Low-end mode. Fewer effects for older devices. Find it in Settings > Display options. It is off by default. Turn it off again to undo.',
  'Drag sensitivity. Changes how far your drag moves the player. Find it in Settings > Controls. Choose Slow, Normal or Fast. Normal is the default. Choose Normal to undo.',
  'Spoken end summary. Reads your result after a run. Find it in Settings > Sound. It is off by default. Turn it off again to undo.',
  'Hazard shape markers. Hazards show shapes as well as color. No setup is needed. Default is on. There is nothing to undo.',
  'Collection search and helper. Collection has search and rarity filters. A helper line shows the next crate price (50 SPARKS). It only reads, and it never buys.',
  'Calm Play and Reduce Motion. Calm Play keeps the screen still. Reduce Motion also keeps it still, and it wins if both are on. The new settings do not change this. Turn both off to undo.',
  'Share result. On the end card, tap Save result image. Choose Square for a 1080x1080 picture, or Story for a tall 1080x1920 picture. Nothing is sent until you choose to share. To undo, delete the picture on your phone.',
  'Backup preview. After you enter a backup code, the game shows it before you tap Replace. Tap Cancel to keep your save. Your save does not change until you tap Replace.',
  'If a name gets 5 reports on 5 different days, the name is hidden from the leaderboard. Scores are kept.',
];

const ZH_VALUES = [
  '低特效模式。适合较旧设备，减少特效。在“设置 > 显示选项”开启。默认关闭。再次关闭即可恢复。',
  '拖动灵敏度。调整拖动时玩家移动的距离。在“设置 > 控制”选择慢、标准或快。默认标准。选“标准”即可恢复。',
  '朗读成绩总结。每局后朗读成绩。在“设置 > 声音”开启。默认关闭。再次关闭即可恢复。',
  '障碍物形状标记。障碍物同时显示形状和颜色。无需设置。默认开启。无需撤销。',
  '图鉴搜索与提示。图鉴有搜索和稀有度筛选。提示行显示下一个宝箱的价格（50 火花）。只读，不会自动购买。',
  '平静模式与减少动态效果。平静模式让画面保持静止。减少动态效果也保持静止，两者都开时以减少动态效果为准。新设置不改变这一点。两个都关闭即可恢复。',
  '分享成绩。在结算页点“保存成绩图片”。点“方形”生成 1080x1080 图片，点“故事”生成一张高 1080x1920 的图片。你选择分享前不会发出。删除手机里的图片即可撤销。',
  '存档预览。输入存档码后，游戏在点“替换”前显示这份存档。点“取消”保留当前存档。点“替换”前存档不会改变。',
  '如果一个名字在 5 个不同的日子里收到 5 次举报，这个名字就会被隐藏，不再显示在排行榜上。成绩会保留。',
];

function extractKeys(constName: string): string[] {
  const start = stringsSrc.indexOf(`const ${constName}`);
  const end = stringsSrc.indexOf('\n};', start);
  const block = stringsSrc.slice(start, end);
  return [...block.matchAll(/^  '([^']+)':/gm)].map((m) => m[1]);
}

function extractEntryTexts(className: string): string[] {
  return [...html.matchAll(new RegExp(`<span class="${className}"[^>]*>([^<]*)</span>`, 'g'))].map((m) => m[1]);
}

function decodeHtml(value: string): string {
  return value.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&');
}

describe('Help page text update', () => {
  it('keeps existing Help strings and adds all entries in the same EN and zh key order', () => {
    expect(t('help.title', 'en')).toBe('Help');
    expect(t('help.title', 'zh')).toBe('帮助');
    expect(t('help.close', 'en')).toBe('Close');
    expect(t('help.close', 'zh')).toBe('关闭');
    expect(extractKeys('EN_HELP_STRINGS')).toEqual(['help.title', 'help.close', ...EN_KEYS]);
    expect(extractKeys('ZH_HELP_STRINGS')).toEqual(['help.title', 'help.close', ...EN_KEYS]);
    for (let i = 0; i < EN_KEYS.length; i++) {
      expect(t(EN_KEYS[i], 'en')).toBe(EN_VALUES[i]);
      expect(t(EN_KEYS[i], 'zh')).toBe(ZH_VALUES[i]);
    }
  });

  it('shows the new entries on the Help page under the real built section names', () => {
    const entriesEn = extractEntryTexts('help-entry-en').map(decodeHtml);
    const entriesZh = extractEntryTexts('help-entry-zh').map(decodeHtml);
    expect(entriesEn).toHaveLength(9);
    expect(entriesZh).toHaveLength(9);
    expect([...entriesEn].sort()).toEqual([...EN_VALUES].sort());
    expect([...entriesZh].sort()).toEqual([...ZH_VALUES].sort());

    const cardFor = (id: string) => {
      const start = html.indexOf(`id="help-topic-${id}"`);
      const end = html.indexOf('</article>', start);
      return html.slice(start, end);
    };
    // Settings and display has no exact built Help section; entries go under real built sections.
    expect(cardFor('1')).toContain('Spoken end summary.');
    expect(cardFor('1')).toContain('Hazard shape markers.');
    expect(cardFor('1')).toContain('If a name gets 5 reports on 5 different days');
    expect(cardFor('2')).toContain('Drag sensitivity.');
    expect(cardFor('4')).toContain('Low-end mode.');
    expect(cardFor('4')).toContain('Calm Play and Reduce Motion.');
    expect(cardFor('6')).toContain('Collection search and helper.');
    // Sharing and backup maps to the real built Save and Backup section.
    expect(cardFor('9')).toContain('Share result.');
    expect(cardFor('9')).toContain('Backup preview.');
  });

  it('has no em dash or emoji in the new Help copy', () => {
    const all = [...EN_VALUES, ...ZH_VALUES].join('\n');
    expect(all).not.toContain('\u2014');
    expect(all).not.toMatch(/\p{Extended_Pictographic}/u);
    const entries = [...extractEntryTexts('help-entry-en'), ...extractEntryTexts('help-entry-zh')].join('\n');
    expect(entries).not.toContain('\u2014');
    expect(entries).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('keeps the Hazard shape markers line unchanged because it has no switch', () => {
    expect(EN_VALUES[3]).toBe('Hazard shape markers. Hazards show shapes as well as color. No setup is needed. Default is on. There is nothing to undo.');
    expect(ZH_VALUES[3]).toBe('障碍物形状标记。障碍物同时显示形状和颜色。无需设置。默认开启。无需撤销。');
  });
});
