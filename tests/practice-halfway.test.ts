import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { GameEngine } from '../src/game/engine';
import { getLevel, MAX_LEVEL, LEVELS_TABLE } from '../src/game/levels';
import {
  halfwayBossSpawnTime,
  halfwayPracticeAvailable,
  halfwayTimeSeconds,
} from '../src/game/halfwayPractice';
import { LevelSelectUI } from '../src/ui/levelSelect';
import { STRINGS, t } from '../src/game/strings';
import { setLang } from '../src/i18n';
import { QUEST_STORAGE_KEYS } from '../src/game/quests';
import { WEEKLY_GOAL_STORAGE_KEYS } from '../src/game/weeklyGoal';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');
const CTRL = { axis: 0, dragTargetX: null, snap: false };

let game: Game | null = null;
let fetchSpy: ReturnType<typeof vi.fn>;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId(id).click();
}

function dispose(): void {
  if (game) {
    try {
      game.destroy();
    } catch {
      /* ignore */
    }
    game = null;
  }
  document.body.innerHTML = '';
}

function freshMenu(): Game {
  game = new Game();
  const g = game;
  if (g.debugState().screen === 'launch') click('btn-launch-start');
  expect(g.debugState().screen).toBe('menu');
  return g;
}

function seedCleared(g: Game, levels: number[]): void {
  g.debugMergeCampaign({
    levels: Object.fromEntries(levels.map((level) => [String(level), { cleared: true, stars: 3, best: 1 }])),
    lateUnlocked: false,
  });
}

function setQuestDay(day: string, prog: { run: number; dodge: number; level: number }): void {
  window.localStorage.setItem(QUEST_STORAGE_KEYS.day, day);
  window.localStorage.setItem(QUEST_STORAGE_KEYS.hi, day);
  window.localStorage.setItem(QUEST_STORAGE_KEYS.prog, JSON.stringify(prog));
  window.localStorage.setItem(QUEST_STORAGE_KEYS.claim, '[]');
}

function storageSnapshot(): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i);
    if (key) out[key] = window.localStorage.getItem(key);
  }
  return out;
}

function makeEngine(level: number, startTime: number): GameEngine {
  const engine = new GameEngine({ reducedMotion: true, onEvent: () => {} });
  engine.reset({ width: 1000, height: 1000, bottomOffset: 150 }, getLevel(level), false, startTime);
  return engine;
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchSpy = vi.fn(() => {
    throw new Error('network is not allowed in half-way practice');
  });
  vi.stubGlobal('fetch', fetchSpy);
  window.localStorage.clear();
  document.body.innerHTML = MARKUP;
  setLang('en');
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
    const noop = () => {};
    const gradient = () => ({ addColorStop: noop });
    return new Proxy(
      {
        measureText: (text: string) => ({ width: text.length * 8 }),
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        createPattern: () => null,
        getLineDash: () => [],
        setTransform: noop,
        clearRect: noop,
        save: noop,
        restore: noop,
        translate: noop,
        rotate: noop,
        scale: noop,
        beginPath: noop,
        closePath: noop,
        moveTo: noop,
        lineTo: noop,
        arc: noop,
        arcTo: noop,
        ellipse: noop,
        quadraticCurveTo: noop,
        bezierCurveTo: noop,
        rect: noop,
        fill: noop,
        stroke: noop,
        fillRect: noop,
        strokeRect: noop,
        clip: noop,
        drawImage: noop,
        setLineDash: noop,
      },
      { get: (target, prop) => (prop in target ? target[prop as keyof typeof target] : noop), set: () => true },
    ) as unknown as CanvasRenderingContext2D;
  });
});

afterEach(() => {
  dispose();
  setLang('en');
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('halfway practice rules and strings', () => {
  it('uses floor((30 + L) / 2) seconds for every level', () => {
    for (let level = 1; level <= MAX_LEVEL; level += 1) {
      expect(halfwayTimeSeconds(level)).toBe(Math.floor((30 + level) / 2));
    }
    expect(halfwayTimeSeconds(1)).toBe(15);
    expect(halfwayTimeSeconds(15)).toBe(22);
    expect(halfwayTimeSeconds(30)).toBe(30);
    expect(halfwayTimeSeconds(45)).toBe(37);
    expect(halfwayTimeSeconds(60)).toBe(45);
    expect(halfwayTimeSeconds(70)).toBe(50);
    expect(halfwayTimeSeconds(75)).toBe(52);
    expect(halfwayTimeSeconds(100)).toBe(65);
  });

  it('spawns a boss at its normal time when still ahead, else after 1 s', () => {
    expect(halfwayBossSpawnTime(22, 27)).toBe(27);
    expect(halfwayBossSpawnTime(30, 42)).toBe(42);
    expect(halfwayBossSpawnTime(37, 1)).toBe(38);
    expect(halfwayBossSpawnTime(45, 1)).toBe(46);
    expect(halfwayBossSpawnTime(52, 0)).toBe(53);
    expect(halfwayBossSpawnTime(0, 0)).toBe(0);
    expect(halfwayBossSpawnTime(10, 10)).toBe(10);
  });

  it('reads the cleared-level list and clamps invalid ids', () => {
    const cleared = new Set([1, 15, 100]);
    expect(halfwayPracticeAvailable(cleared, 1)).toBe(true);
    expect(halfwayPracticeAvailable(cleared, 15)).toBe(true);
    expect(halfwayPracticeAvailable(cleared, 2)).toBe(false);
    expect(halfwayPracticeAvailable(cleared, 0)).toBe(false);
    expect(halfwayPracticeAvailable(cleared, 101)).toBe(false);
    expect(halfwayPracticeAvailable(cleared, Number.NaN)).toBe(false);
  });

  it('has the exact EN and zh strings', () => {
    expect(t('practice.halfway', 'en')).toBe('From halfway');
    expect(t('practice.noRewards', 'en')).toBe('Practice, no rewards');
    expect(t('practice.halfway', 'zh')).toBe('从中点开始');
    expect(t('practice.noRewards', 'zh')).toBe('练习模式，无奖励');
    expect(Object.keys(STRINGS.en).filter((key) => key.startsWith('practice.')).sort()).toEqual(
      Object.keys(STRINGS.zh).filter((key) => key.startsWith('practice.')).sort(),
    );
  });
});

describe('level select halfway button', () => {
  it('shows the 48 px button only on cleared levels, between Play and PRACTICE', () => {
    window.localStorage.clear();
    document.body.innerHTML = `
      <div id="app" data-reduce-motion="true">
        <div id="levels-summary"></div>
        <div id="levels-scroll"><div id="level-grid"></div><p id="levels-allclear" hidden></p></div>
      </div>`;
    const picked: number[] = [];
    const around: number[] = [];
    const practiced: number[] = [];
    const defs = [1, 2, 15, 16].map((level) => LEVELS_TABLE[level - 1]);
    const ui = new LevelSelectUI(
      {
        scroll: document.getElementById('levels-scroll') as HTMLElement,
        grid: document.getElementById('level-grid') as HTMLElement,
        allClear: document.getElementById('levels-allclear') as HTMLElement,
        summary: document.getElementById('levels-summary') as HTMLElement,
      },
      {
        onPick: (level) => picked.push(level),
        onHalfway: (level) => around.push(level),
        onPractice: (level) => practiced.push(level),
      },
      { defs, isReducedMotion: () => true },
    );
    ui.render({
      levels: {
        '1': { cleared: true, stars: 3, best: 100 },
        '2': { cleared: false, stars: 0, best: 0 },
        '15': { cleared: true, stars: 2, best: 50 },
        '16': { cleared: false, stars: 0, best: 0 },
      },
      lateUnlocked: false,
    });
    const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.level-halfway-btn'));
    expect(buttons.map((b) => b.dataset.halfwayLevel)).toEqual(['1', '15']);
    expect(buttons.every((b) => b.textContent === 'From halfway')).toBe(true);
    expect(document.querySelector('.level-tile[data-level="2"]')?.parentElement?.querySelector('.level-halfway-btn')).toBeNull();
    const cell15 = document.querySelector('.level-tile[data-level="15"]')?.parentElement as HTMLElement;
    expect(Array.from(cell15.children).map((el) => (el as HTMLElement).dataset.level ? 'level-tile' : el.className)).toEqual([
      'level-tile',
      'level-halfway-btn',
      'level-practice-btn',
    ]);
    expect(cell15.querySelector('.level-practice-btn')?.textContent).toBe('PRACTICE');
    buttons[1].click();
    expect(around).toEqual([15]);
    expect(picked).toEqual([]);
    expect(practiced).toEqual([]);
    expect(CSS).toMatch(/\.level-cell\s*\{[^}]*gap:\s*12px;/s);
    expect(CSS).toMatch(/\.level-halfway-btn\s*\{[^}]*height:\s*48px;[^}]*min-height:\s*48px;/s);
    ui.destroy();
  });

  it('renders a localized halfway button in zh', () => {
    window.localStorage.setItem('nd.lang', 'zh');
    document.body.innerHTML = `
      <div id="app" data-reduce-motion="true">
        <div id="levels-summary"></div>
        <div id="levels-scroll"><div id="level-grid"></div><p id="levels-allclear" hidden></p></div>
      </div>`;
    const ui = new LevelSelectUI(
      {
        scroll: document.getElementById('levels-scroll') as HTMLElement,
        grid: document.getElementById('level-grid') as HTMLElement,
        allClear: document.getElementById('levels-allclear') as HTMLElement,
        summary: document.getElementById('levels-summary') as HTMLElement,
      },
      { onPick: () => {}, onHalfway: () => {} },
      { defs: [LEVELS_TABLE[0]], isReducedMotion: () => true },
    );
    ui.render({ levels: { '1': { cleared: true, stars: 3, best: 100 } }, lateUnlocked: false });
    expect(document.querySelector('.level-halfway-btn')?.textContent).toBe('从中点开始');
    ui.destroy();
  });
});

describe('engine half-way start', () => {
  it('starts regular levels at half-way from the normal player position with spawns only from then on', () => {
    const engine = makeEngine(1, 15);
    expect(engine.time).toBe(15);
    expect(engine.score).toBe(0);
    expect(engine.player.x).toBe(500);
    expect(engine.player.y).toBe(850);
    expect(engine.obstacles).toHaveLength(0);
    expect(engine.pickups).toHaveLength(0);
    engine.update(0.7, CTRL);
    expect(engine.obstacles).toHaveLength(0);
    engine.update(0.2, CTRL);
    expect(engine.time).toBeCloseTo(15.9, 6);
    expect(engine.obstacles.length).toBeGreaterThan(0);
  });

  it('starts late campaign levels at half-way and skips the level 70 wall at t=45', () => {
    const engine = makeEngine(70, 50);
    expect(engine.time).toBe(50);
    expect(engine.obstacles).toHaveLength(0);
    for (let i = 0; i < 30; i += 1) engine.update(0.1, CTRL);
    expect(engine.time).toBeCloseTo(53, 6);
    expect(engine.spawnLog.length).toBeGreaterThan(0);
    expect(engine.spawnLog.every((entry) => entry.time >= 50 - 1e-9)).toBe(true);
    expect(engine.spawnLog.some((entry) => entry.kind === 'EXTRA')).toBe(false);
  });

  it('fills boss health and spawns L45/60/75 bosses after 1 s when their normal time is past', () => {
    const boss3 = makeEngine(45, 37);
    expect(boss3.time).toBe(37);
    expect(boss3.boss3Info.pips).toBe(0);
    expect(boss3.boss3Info.totalPips).toBe(36);
    expect(boss3.boss3Info.nextWaveAt).toBe(38);
    boss3.update(0.5, CTRL);
    expect(boss3.boss3Info.wavesSpawned).toBe(0);
    boss3.update(0.6, CTRL);
    expect(boss3.boss3Info.wavesSpawned).toBeGreaterThan(0);

    const boss4 = makeEngine(60, 45);
    expect(boss4.time).toBe(45);
    expect(boss4.boss4Info.pips).toBe(0);
    expect(boss4.boss4Info.totalPips).toBe(45);
    expect(boss4.boss4Info.nextGateAt).toBe(46);
    boss4.update(0.5, CTRL);
    expect(boss4.boss4Info.wavesSpawned).toBe(0);
    boss4.update(0.6, CTRL);
    expect(boss4.boss4Info.wavesSpawned).toBeGreaterThan(0);

    const boss5 = makeEngine(75, 52);
    expect(boss5.time).toBe(52);
    expect(boss5.boss5Info?.pips).toBe(0);
    expect(boss5.boss5Info?.totalPips).toBe(48);
    expect(boss5.boss5Info?.nextBeatAt).toBe(53);
    boss5.update(0.5, CTRL);
    expect(boss5.boss5Info?.activeKind).toBeNull();
    boss5.update(0.6, CTRL);
    expect(boss5.boss5Info?.activeKind).not.toBeNull();
  });

  it('keeps gauntlet boss spawn times at L15 and L30', () => {
    const l15 = makeEngine(15, 22);
    expect(l15.time).toBe(22);
    expect(l15.gauntletInfo.start).toBe(27);
    expect(l15.gauntletInfo.wave).toBe(0);
    const l30 = makeEngine(30, 30);
    expect(l30.time).toBe(30);
    expect(l30.gauntletInfo.start).toBe(42);
    expect(l30.gauntletInfo.wave).toBe(0);
  });
});

describe('halfway practice game flow and no rewards', () => {
  it('grants 0 SPARKS, 0 quest counts, no milestones and no run ticket writes', () => {
    const g = freshMenu();
    g.debugSetToday('2026-12-17');
    setQuestDay('2026-12-17', { run: 0, dodge: 0, level: 0 });
    window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.week, '2026-12-14');
    window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.claim, '');
    window.localStorage.setItem(WEEKLY_GOAL_STORAGE_KEYS.prog, JSON.stringify({ runs: 0, boss: 0, qdays: 0 }));
    g.debugMergeSave({ sparks: 1234 });
    seedCleared(g, [1, 45]);
    click('btn-levels');
    expect(g.debugState().screen).toBe('levels');
    const beforeStorage = storageSnapshot();
    const beforeSave = JSON.parse(JSON.stringify(g.debugState().save));
    const beforeQuests = JSON.parse(JSON.stringify(g.debugState().quests));

    const btn = document.querySelector<HTMLButtonElement>('.level-halfway-btn[data-halfway-level="45"]');
    expect(btn).not.toBeNull();
    btn!.click();
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().practice).toMatchObject({
      active: true,
      halfway: true,
      halfwaySeconds: 37,
      level: 45,
    });
    expect(g.debugState().time).toBe(37);
    expect(g.debugState().playerX).toBe(500);
    expect(g.debugState().playerY).toBe(850);
    expect(g.debugState().obstacles).toHaveLength(0);
    expect(g.debugState().quests.runId).toBe('');
    expect(byId('practice-badge').hidden).toBe(false);
    expect(byId('practice-badge').textContent).toBe('Practice, no rewards');
    expect(byId('app').classList.contains('is-practice-halfway')).toBe(true);
    expect(byId('boss-bar').getAttribute('aria-valuenow')).toBe('36');
    expect(byId('boss-bar').querySelectorAll('i.is-lost')).toHaveLength(0);

    // The dodge event path must not add quest progress in practice.
    (g as unknown as { noteQuestDodge: () => void }).noteQuestDodge();
    expect(g.debugState().quests.prog).toEqual(beforeQuests.prog);
    expect(g.debugState().smashes).toBe(0);
    expect(g.debugState().milestones).toBe(0);
    expect(g.debugState().save.sparks).toBe(1234);

    expect(g.debugPracticeFinish(38_000, true)).toBe(true);
    expect(g.debugState().screen).toBe('practice-result');
    expect(g.debugState().save.sparks).toBe(1234);
    expect(g.debugState().lastSparks).toBe(0);
    expect(g.debugState().runCommitted).toBe(false);
    expect(byId('practice-badge').hidden).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();

    const afterStorage = storageSnapshot();
    for (const key of Object.keys(beforeStorage)) {
      if (key === 'nd.lvScroll') continue;
      expect(afterStorage[key], `storage key ${key}`).toBe(beforeStorage[key]);
    }
    for (const key of Object.keys(afterStorage)) {
      if (key === 'nd.lvScroll') continue;
      if (!(key in beforeStorage)) expect(afterStorage[key], `new storage key ${key}`).toBeNull();
    }
    expect(afterStorage['nd.st.pracRuns']).toBe(beforeStorage['nd.st.pracRuns']);
    expect(afterStorage['nd.st.pracBosses']).toBe(beforeStorage['nd.st.pracBosses']);
    expect(afterStorage['nd.milestones']).toBe(beforeStorage['nd.milestones']);
    expect(afterStorage['neonDodge.leaderboard']).toBe(beforeStorage['neonDodge.leaderboard']);
    expect(afterStorage[WEEKLY_GOAL_STORAGE_KEYS.prog]).toBe(beforeStorage[WEEKLY_GOAL_STORAGE_KEYS.prog]);
  });

  it('keeps the badge localized and retries from halfway', () => {
    const g = freshMenu();
    seedCleared(g, [1, 45]);
    expect(g.debugStartHalfwayPractice(45)).toBe(true);
    expect(g.debugState().practice.halfway).toBe(true);
    expect(byId('practice-badge').textContent).toBe('Practice, no rewards');
    setLang('zh');
    expect(byId('practice-badge').textContent).toBe('练习模式，无奖励');
    setLang('en');
    expect(g.debugPracticeFinish(38_000, true)).toBe(true);
    click('btn-practice-retry');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().practice.halfway).toBe(true);
    expect(g.debugState().time).toBe(37);
    expect(byId('practice-badge').hidden).toBe(false);
    expect(byId('practice-badge').textContent).toBe('Practice, no rewards');
  });

  it('quit resets the same level to a normal start and hides the badge', () => {
    const g = freshMenu();
    seedCleared(g, [1]);
    expect(g.debugStartHalfwayPractice(1)).toBe(true);
    expect(g.debugState().time).toBe(15);
    expect(byId('practice-badge').hidden).toBe(false);
    click('btn-pause');
    expect(g.debugState().screen).toBe('paused');
    click('btn-menu-pause');
    expect(g.debugState().screen).toBe('levels');
    expect(byId('practice-badge').hidden).toBe(true);
    expect(byId('app').classList.contains('is-practice-halfway')).toBe(false);
    const tile = document.querySelector<HTMLButtonElement>('.level-tile[data-level="1"]');
    expect(tile).not.toBeNull();
    tile!.click();
    expect(g.debugState().screen).toBe('intro');
    click('btn-intro-play');
    expect(g.debugState().screen).toBe('playing');
    expect(g.debugState().practice.active).toBe(false);
    expect(g.debugState().practice.halfway).toBe(false);
    expect(g.debugState().time).toBe(0);
    expect(byId('practice-badge').hidden).toBe(true);
  });

  it('hides the button on uncleared levels and does not render it from debug starts', () => {
    const g = freshMenu();
    seedCleared(g, [1]);
    expect(g.debugStartHalfwayPractice(2)).toBe(false);
    click('btn-levels');
    expect(document.querySelector('.level-halfway-btn[data-halfway-level="1"]')).not.toBeNull();
    expect(document.querySelector('.level-halfway-btn[data-halfway-level="2"]')).toBeNull();
  });

  it('has no halfway control in Duel or Quick Match markup', () => {
    const duelStart = HTML.indexOf('id="screen-duel');
    const quickStart = HTML.indexOf('id="screen-quick');
    expect(duelStart).toBeGreaterThan(-1);
    expect(quickStart).toBeGreaterThan(-1);
    for (const start of [duelStart, quickStart]) {
      const slice = HTML.slice(start, start + 6000);
      expect(slice).not.toContain('level-halfway');
      expect(slice).not.toContain('From halfway');
      expect(slice).not.toContain('从中点开始');
    }
    expect(CSS).toContain('.practice-badge');
    expect(HTML).toContain('id="practice-badge"');
    expect(HTML).toContain('Practice, no rewards');
  });
});
