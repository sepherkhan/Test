import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { CampaignStore } from '../src/game/campaignSave';
import { SAVE_VERSION, SaveStore, defaultSave } from '../src/game/save';
import { STORAGE_KEYS } from '../src/game/config';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const BODY = HTML.match(/<body[^>]*>([\s\S]*?)<\/body>/)?.[1] ?? '';
const MARKUP = BODY.replace(/<script[\s\S]*?<\/script>/g, '');

let game: Game | null = null;

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
}

function click(id: string): void {
  byId(id).click();
}

function mountGame(): Game {
  game = new Game();
  return game;
}

function disposeGame(): void {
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

function openDevPanel(): void {
  if (game?.debugState().screen === 'menu') click('btn-settings');
  expect(game?.debugState().screen).toBe('settings');
  const versionRow = byId('set-version-row');
  for (let i = 0; i < 7; i++) versionRow.click();
  expect(byId('dev-panel').hidden).toBe(false);
}

function applyDevCheat(code: string): string {
  const input = byId<HTMLInputElement>('dev-cheat-input');
  input.value = code;
  byId('btn-dev-apply').click();
  const msg = byId('dev-cheat-msg');
  expect(msg.dataset.state).toBe('ok');
  return msg.textContent ?? '';
}

function saveFixture() {
  return { ...defaultSave(), best: 5400, sparks: 800, onboarded: true, updatedAt: 1_700_000_000_000 };
}

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  document.body.innerHTML = MARKUP;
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
        measureText: (t: string) => ({ width: t.length * 8 }),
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
  disposeGame();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('game boot with a bad save', () => {
  it('boots from a corrupt main save with a valid backup, keeps the raw text, and DEV cheats still work', () => {
    const good = saveFixture();
    const bad = '{"v":3,"best":99999,"sparks":777,"owned":["animal-tabby-cat"';
    window.localStorage.setItem('nd.seenIntro', 'true');
    window.localStorage.setItem(STORAGE_KEYS.save, bad);
    window.localStorage.setItem(STORAGE_KEYS.saveBackup, JSON.stringify(good));

    const g = mountGame();
    expect(g.debugState().screen).toBe('menu');
    expect(g.debugState().saveHealth.issue).toBe('recovered');
    expect(g.debugState().saveHealth.recoveredFromBackup).toBe(true);
    expect(g.debugState().save.best).toBe(5400);
    expect(g.debugState().save.sparks).toBe(800);
    expect(byId('save-warning').hidden).toBe(true);
    expect(window.localStorage.getItem(STORAGE_KEYS.saveUnreadable)).toBe(bad);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.save) ?? '{}').best).toBe(5400);

    openDevPanel();
    const message = applyDevCheat('SPARKS250');
    expect(message).toContain('250');
    expect(new SaveStore().readStored().sparks).toBe(1050);
  });

  it('boots with an unreadable save and no backup, shows the existing save-error state, keeps the bad raw save, and DEV still works', () => {
    const bad = '{"v":3,"best":5000,"sparks":777,"owned":["classic"';
    window.localStorage.setItem('nd.seenIntro', 'true');
    window.localStorage.setItem(STORAGE_KEYS.save, bad);

    const g = mountGame();
    expect(g.debugState().screen).toBe('menu');
    expect(g.debugState().saveHealth.issue).toBe('unreadable');
    expect(g.debugState().saveHealth.recoveredFromBackup).toBe(false);
    expect(byId('save-warning').hidden).toBe(false);
    const warningText = byId('save-warning-text').textContent ?? '';
    expect(warningText).toContain('SAVE UNREADABLE');
    expect(warningText).not.toMatch(/Error:|at \w+ \(|\.ts:\d+/);
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBe(bad);
    expect(window.localStorage.getItem(STORAGE_KEYS.saveBackup)).toBeNull();
    expect(window.localStorage.getItem(STORAGE_KEYS.saveUnreadable)).toBe(bad);

    openDevPanel();
    const message = applyDevCheat('SPARKS100');
    expect(message).toContain('100');
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBe(bad);
    expect(byId('save-warning').hidden).toBe(false);
  });

  it('boots with a version 4 save without overwriting it and tells the player to update', () => {
    const v4 = { ...saveFixture(), v: 4, best: 77777, sparks: 8888, futureField: { kept: true } };
    const rawV4 = JSON.stringify(v4);
    const backup = JSON.stringify({ ...saveFixture(), best: 1234, sparks: 200, updatedAt: 50 });
    window.localStorage.setItem('nd.seenIntro', 'true');
    window.localStorage.setItem(STORAGE_KEYS.save, rawV4);
    window.localStorage.setItem(STORAGE_KEYS.saveBackup, backup);

    const g = mountGame();
    expect(g.debugState().screen).toBe('menu');
    expect(g.debugState().saveHealth.issue).toBe('newer');
    expect(g.debugState().saveHealth.newerVersion).toBe(4);
    expect(byId('save-warning').hidden).toBe(false);
    const warningText = byId('save-warning-text').textContent ?? '';
    expect(warningText).toContain('Update the game');
    expect(warningText).not.toMatch(/Error:|at \w+ \(|\.ts:\d+/);
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBe(rawV4);
    expect(window.localStorage.getItem(STORAGE_KEYS.saveBackup)).toBe(backup);
    expect(g.debugState().save.best).not.toBe(77777);

    openDevPanel();
    applyDevCheat('SPARKS100');
    expect(window.localStorage.getItem(STORAGE_KEYS.save)).toBe(rawV4);
    expect(window.localStorage.getItem(STORAGE_KEYS.saveBackup)).toBe(backup);
    expect(new SaveStore().storageIssue).toBe('newer');
    expect(new CampaignStore().storageIssue).not.toBe('newer');
  });

  it('boots with a partially bad save, keeps good fields, and the game stays usable', () => {
    const partial = {
      v: 3,
      best: 4321,
      sparks: 'not-a-number',
      owned: ['animal-tabby-cat'],
      skin: 'animal-tabby-cat',
      ballSpeed: 999,
      updatedAt: 500,
    };
    window.localStorage.setItem('nd.seenIntro', 'true');
    window.localStorage.setItem(STORAGE_KEYS.save, JSON.stringify(partial));

    const g = mountGame();
    expect(g.debugState().screen).toBe('menu');
    expect(g.debugState().saveHealth.issue).toBe('none');
    expect(g.debugState().save.best).toBe(4321);
    expect(g.debugState().save.skin).toBe('animal-tabby-cat');
    expect(g.debugState().save.ballSpeed).toBeLessThanOrEqual(150);
    expect(byId('save-warning').hidden).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.save) ?? '{}').best).toBe(4321);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEYS.save) ?? '{}').v).toBe(SAVE_VERSION);
  });
});
