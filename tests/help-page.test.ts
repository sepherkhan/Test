import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';
import { SAVE_VERSION } from '../src/game/save';

const ROOT = path.resolve(__dirname, '..');
const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = readFileSync(path.join(ROOT, 'src', 'style.css'), 'utf8');
const helpSrc = readFileSync(path.join(ROOT, 'src', 'ui', 'help.ts'), 'utf8');

const INDEX_EN = [
  'Basics',
  'Controls',
  'Pause',
  'Calm Play',
  'Reduce Motion',
  'Crates and SPARKS',
  'Daily and Weekly',
  'Duel',
  'Save and Backup',
  'Support',
  'Names and Reports',
];
const INDEX_ZH = ['基础玩法', '操作', '暂停', '平静模式', '减少动态效果', '宝箱与火花', '每日与每周', '好友对战', '存档与备份', '支持', '名字与举报'];

const TITLES_EN = INDEX_EN;
const TITLES_ZH = INDEX_ZH;

const BODIES_EN = [
  'NEON DODGE is a free browser arcade dodger. You move a cyan orb at the bottom. Avoid hazards, collect gold stars and pickups, and survive to score. Play 100 campaign levels with bosses at L15, L30, L45, L60, and L75, or play Infinite mode. Typed leaderboard names are user content; you can report or block any name.',
  'Drag on the field to move, or use the pads on the left and right. On a keyboard, use the left and right arrow keys.',
  'Tap Pause to stop the run at any time. Resume continues the same run. In campaign and Infinite mode, Restart resets the current run and its score.',
  'Calm Play turns off shake, flashes, pulses, particles, and moving backgrounds. Feedback stays steady and clear. You can turn it on or off in Settings.',
  'Reduce Motion follows your device setting. When it is on, the game reduces motion, and this setting wins over others. Calm Play and Reduce Motion can be used together.',
  'SPARKS come from runs, quests, daily and weekly goals, the 7-day login track, crate milestones, and season tiers. One crate open costs 50 SPARKS; 10 opens cost 500. Odds show before you open. There are 41 crates and 410 skins; duplicates refund 5, 10, 20, 40, or 50 SPARKS by rarity. There are no real-money purchases, no ads, and no login.',
  'Daily quests, the Daily Challenge, and the 7-day login track reset each day at 00:00 UTC+8. The weekly goal resets every Monday at 00:00 UTC+8. Season 1 runs from 2027-01-05 to 2027-02-02 UTC+8, with 6 tiers and up to 900 SPARKS.',
  'Duel is a 1v1 match. A friend room uses a 4-character code; the room owner starts the match. Quick Match pairs you with a labeled Computer opponent when no player is found. Duel does not give SPARKS. A Duel room stays open for 30 minutes. After about 10 seconds, a computer player button appears. The room closes 45 seconds after a match ends.',
  'Your save is stored in this browser on this device. Use Export and Import in Settings to move your save with a backup code. A backup code contains your progress, so keep it private. Export a backup before you clear browser data.',
  'Open the Support page from Settings for common problems and how to send a bug report.',
  'If a name gets 5 reports on 5 different days, the name is hidden from the leaderboard. Scores are kept.',
];

const BODIES_ZH = [
  '这是免费的网页街机躲避游戏。你控制底部的青色光球，避开障碍，收集金星和道具，存活得分。游戏有 100 个关卡，首领在 L15、L30、L45、L60、L75，另有无限模式。排行榜上的名字由玩家输入，你可以举报或屏蔽任何名字。',
  '在场上拖动来移动，或使用左右两侧的按键。使用键盘时，用左右方向键移动。',
  '点“暂停”可随时停止本局。点“继续”回到原来的进度。在关卡和无限模式中，“重新开始”会重置本局及本局分数。',
  '平静模式会关闭震动、闪光、脉冲、粒子和移动背景。反馈保持稳定清楚。你可以在设置中开启或关闭。',
  '减少动态效果跟随设备设置。开启后，游戏会减少动态效果，并优先于其他设置。平静模式和减少动态效果可以同时使用。',
  '火花来自游玩、任务、每日和每周目标、7 日登录、宝箱里程碑和赛季奖励。开启 1 个宝箱需 50 火花，十连开需 500 火花，概率会在开启前显示。游戏有 41 个宝箱和 410 款皮肤；重复皮肤按稀有度返还 5、10、20、40 或 50 火花。游戏没有真实付费、没有广告，也不需要登录。',
   '每日任务、每日挑战和 7 日登录在 UTC+8 每天 0 点刷新。每周目标在 UTC+8 每周一 0 点刷新。第 1 赛季时间为 2027-01-05 至 2027-02-02（UTC+8），共 6 档，最多 900 火花。',
   '好友对战是 1 对 1 比赛。好友房间使用 4 位房间代码，由房主开始比赛。快速匹配找不到玩家时，会与标注为电脑玩家的对手比赛。好友对战不发火花。好友对战房间会保持开放 30 分钟。大约 10 秒后，会出现电脑玩家按钮。房间会在对战结束 45 秒后关闭。',
  '存档保存在本设备此浏览器中。你可以在设置中使用“导出”和“导入”，用备份码转移存档。备份码包含你的进度，请妥善保管。清除浏览器数据前，请先导出备份。',
  '请从设置中打开“支持”页面，查看常见问题的处理办法以及如何发送问题报告。',
  '如果一个名字在 5 个不同的日子里收到 5 次举报，这个名字就会被隐藏，不再显示在排行榜上。成绩会保留。',
];

describe('Pass F item 10 Help page', () => {
  it('keeps all 10 exact EN and zh topics, titles, bodies and index links', () => {
    const helpBlock = html.slice(html.indexOf('id="help-sheet"'), html.indexOf('<!-- Achievements -->'));
    expect(helpBlock).toContain('>Help</span>');
    expect(helpBlock).toContain('>帮助</span>');
    expect(helpBlock).toContain('>Topics</span>');
    expect(helpBlock).toContain('>目录</span>');
    const indexLinks = Array.from(helpBlock.matchAll(/<a class="help-index__link" href="#help-topic-(\d+)">([\s\S]*?)<\/a>/g));
    expect(indexLinks.length).toBe(11);
    for (let i = 0; i < 11; i++) {
      expect(indexLinks[i][1]).toBe(String(i + 1));
      expect(indexLinks[i][2]).toContain(`>${INDEX_EN[i]}</span>`);
      expect(indexLinks[i][2]).toContain(`>${INDEX_ZH[i]}</span>`);
    }
    const cards = Array.from(helpBlock.matchAll(/<article class="help-card" id="help-topic-(\d+)" data-faq="(\d+)">([\s\S]*?)<\/article>/g));
    expect(cards.length).toBe(11);
    for (let i = 0; i < 11; i++) {
      expect(cards[i][1]).toBe(String(i + 1));
      expect(cards[i][2]).toBe(String(i + 1));
      expect(cards[i][3]).toContain(`<span class="help-question-en">${TITLES_EN[i]}</span>`);
      expect(cards[i][3]).toContain(`<span class="help-question-zh" lang="zh-CN">${TITLES_ZH[i]}</span>`);
      expect(cards[i][3]).toContain(`<span class="help-answer-en">${BODIES_EN[i]}</span>`);
      expect(cards[i][3]).toContain(`<span class="help-answer-zh" lang="zh-CN">${BODIES_ZH[i]}</span>`);
    }
    expect(helpBlock).toContain('id="btn-help-close"');
    expect(helpBlock).toContain('id="help-scroll"');
    expect(helpBlock).toContain('id="help-list"');
  });

  it('has one 48 px Help row in Settings and one 48 px Close button', () => {
    expect(html).toMatch(/id="btn-help"[^>]*class="settings-help-btn"/);
    expect(css).toMatch(/\.settings-help-btn\s*\{[^}]*min-height:\s*48px;/s);
    expect(css).toMatch(/\.help-close\s*\{[^}]*min-height:\s*48px;/s);
    expect(css).toMatch(/\.help-close\s*\{[^}]*height:\s*auto;/s);
  });

  it('uses the exact layout geometry, palette, typography and 6 px gap', () => {
    expect(css).toMatch(/\.help-sheet__content\s*\{[^}]*width:\s*min\(100%,\s*319px\);/s);
    expect(css).toMatch(/@media \(min-width:\s*768px\)[\s\S]*?\.help-sheet__content,\s*\.help-footer__inner\s*\{[^}]*width:\s*min\(100%,\s*692px\);/s);
    expect(css).toMatch(/\.help-list\s*\{[^}]*gap:\s*6px;/s);
    expect(css).toMatch(/\.help-card\s*\{[^}]*padding:\s*8px;[^}]*border:\s*1px solid #2B2456;[^}]*background:\s*#14102E;/s);
    expect(css).toMatch(/\.help-question\s*\{[^}]*font-size:\s*13px;[^}]*font-weight:\s*700;[^}]*color:\s*#35F2FF;[^}]*font-style:\s*normal;/s);
    expect(css).toMatch(/\.help-answer\s*\{[^}]*font-size:\s*13px;[^}]*color:\s*#F4F1FF;[^}]*font-style:\s*normal;/s);
    expect(css).toMatch(/\.help-sheet__scroll\s*\{[^}]*scroll-behavior:\s*auto;/s);
    expect(css).toMatch(/\.help-sheet__scroll\s*\{[^}]*scroll-snap-type:\s*none;/s);
  });

  it('never imports network, audio, storage or save APIs in HelpUI', () => {
    expect(helpSrc).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
    expect(helpSrc).not.toMatch(/localStorage|sessionStorage|storage|SaveStore/);
    expect(helpSrc).not.toMatch(/audio|Audio|play\(/);
  });

  it('keeps DEV_TOOLS_ENABLED on and SAVE_VERSION at 3', () => {
    expect(DEV_TOOLS_ENABLED).toBe(true);
    expect(SAVE_VERSION).toBe(3);
  });
});
