// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  UPDATE_LINE_ID,
  UPDATE_READY_EN,
  UPDATE_READY_ZH,
  UPDATE_SHOWN_KEY,
  UpdateNotice,
  canShowUpdateLine,
  isCardResultScreen,
  isInRunScreen,
  type StorageLike,
} from '../src/pwa/updatePrompt';
import { buildLineEn, buildLineZh } from '../src/pwa/buildId';

const html = readFileSync('index.html', 'utf8');
const pwaCss = readFileSync('src/pwa.css', 'utf8');

function makeLine(): HTMLButtonElement {
  document.body.innerHTML = `
    <button id="${UPDATE_LINE_ID}" type="button" hidden>
      <span>${UPDATE_READY_EN}</span>
      <span>${UPDATE_READY_ZH}</span>
    </button>
  `;
  return document.getElementById(UPDATE_LINE_ID) as HTMLButtonElement;
}

function makeStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

function fakeControllerChange() {
  const listeners: EventListener[] = [];
  return {
    target: {
      addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
        if (type === 'controllerchange' && typeof listener === 'function') listeners.push(listener);
      },
    },
    fire(type: string) {
      for (const listener of [...listeners]) listener(new Event(type));
    },
  };
}

function waitingWorker(state = 'installed') {
  return { state, postMessage: vi.fn() };
}

describe('service worker update line', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('uses the exact EN/ZH copy and markup placement for the line and Settings build line', () => {
    expect(UPDATE_READY_EN).toBe('Update ready. Tap to restart.');
    expect(UPDATE_READY_ZH).toBe('更新已就绪，点击重启。');
    expect(buildLineEn('abc123')).toBe('Build abc123');
    expect(buildLineZh('abc123')).toBe('版本 abc123');

    const lineIdx = html.indexOf(`id="${UPDATE_LINE_ID}"`);
    const bottomIdx = html.indexOf('class="menu-bottom"');
    const nextScreenIdx = html.indexOf('id="screen-duel"');
    expect(lineIdx).toBeGreaterThan(bottomIdx);
    expect(lineIdx).toBeLessThan(nextScreenIdx);
    expect(html).toContain('Update ready. Tap to restart.');
    expect(html).toContain('更新已就绪，点击重启。');
    expect(html).toMatch(new RegExp(`id="${UPDATE_LINE_ID}"[^>]*hidden`));
    expect(html).toContain('id="settings-build"');
    const versionIdx = html.indexOf('id="btn-settings-version"');
    const buildIdx = html.indexOf('id="settings-build"');
    expect(buildIdx).toBeGreaterThan(versionIdx);
    expect(buildIdx).toBeLessThan(html.indexOf('id="screen-achievements"'));
  });

  it('styles the line at 14 px #A9A3C9 with no motion and Reduce Motion support', () => {
    const start = pwaCss.indexOf('Calm update line');
    expect(start).toBeGreaterThan(-1);
    const block = pwaCss.slice(start);
    expect(block).toContain('#A9A3C9');
    expect(block).toContain('font-size: 14px');
    expect(block).toContain('min-height: 44px');
    expect(block).not.toContain('@keyframes');
    expect(block).not.toMatch(/animation:[^;]*infinite/);
    expect(block).toContain('prefers-reduced-motion: reduce');
    expect(block).toContain("data-reduce-motion='true'");
  });

  it('puts the result-card update line in a static bottom layer above overlays', () => {
    const start = pwaCss.indexOf('#app > .menu-update');
    const rule = pwaCss.slice(start, pwaCss.indexOf('}', start));
    expect(rule).toContain('position: absolute');
    expect(rule).toContain('bottom: calc(var(--safe-bottom) + 12px)');
    expect(rule).toContain('z-index: 37');
    expect(rule).not.toContain('animation');
    expect(rule).not.toContain('transition');
  });

  it('a waiting worker produces the line once and stores the waiting build id', () => {
    const line = makeLine();
    const storage = makeStorage();
    const reload = vi.fn();
    const notice = new UpdateNotice({
      doc: document,
      line,
      storage,
      currentBuildId: 'build-a',
      controllerChangeTarget: null,
      reload,
    });

    expect(notice.announce(waitingWorker(), 'build-b')).toBe(true);
    expect(line.hidden).toBe(false);
    expect(document.querySelectorAll(`#${UPDATE_LINE_ID}`)).toHaveLength(1);
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBe('build-b');
    expect(reload).not.toHaveBeenCalled();

    // Repeated announcements for the same build do not add or reset anything.
    expect(notice.announce(waitingWorker(), 'build-b')).toBe(false);
    expect(document.querySelectorAll(`#${UPDATE_LINE_ID}`)).toHaveLength(1);
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBe('build-b');
    expect(reload).not.toHaveBeenCalled();
  });

  it('a tap asks SKIP_WAITING and a controllerchange reloads once into the new build', () => {
    const line = makeLine();
    const controllerChange = fakeControllerChange();
    const reload = vi.fn();
    const worker = waitingWorker();
    const notice = new UpdateNotice({
      doc: document,
      line,
      storage: makeStorage(),
      currentBuildId: 'build-a',
      controllerChangeTarget: controllerChange.target,
      reload,
    });
    notice.announce(worker, 'build-b');

    line.click();
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();

    controllerChange.fire('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);

    // Guarded: a second controllerchange or tap never reloads again.
    controllerChange.fire('controllerchange');
    line.click();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
  });

  it('never auto-reloads before the player taps the line', () => {
    const line = makeLine();
    const controllerChange = fakeControllerChange();
    const reload = vi.fn();
    const notice = new UpdateNotice({
      doc: document,
      line,
      storage: makeStorage(),
      currentBuildId: 'build-a',
      controllerChangeTarget: controllerChange.target,
      reload,
    });
    notice.announce(waitingWorker(), 'build-b');
    controllerChange.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();
  });

  it('holds the line during a run and shows it on the result or menu screen', () => {
    const line = makeLine();
    const storage = makeStorage();
    const notice = new UpdateNotice({
      doc: document,
      line,
      storage,
      currentBuildId: 'build-a',
      controllerChangeTarget: null,
      reload: vi.fn(),
      initialScreen: 'playing',
    });

    expect(notice.announce(waitingWorker(), 'build-b')).toBe(false);
    expect(line.hidden).toBe(true);
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBeNull();

    notice.setScreen('paused');
    expect(line.hidden).toBe(true);
    notice.setScreen('duel-run');
    expect(line.hidden).toBe(true);
    notice.setScreen('duel-paused');
    expect(line.hidden).toBe(true);
    notice.setScreen('quick');
    expect(line.hidden).toBe(true);
    for (const state of ['levels', 'intro', 'settings', 'daily', 'chain-countdown']) {
      notice.setScreen(state);
      expect(line.hidden, state).toBe(true);
    }

    notice.setScreen('gameover');
    expect(line.hidden).toBe(false);
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBe('build-b');

    notice.setScreen('playing');
    expect(line.hidden).toBe(true);
    notice.setScreen('menu');
    expect(line.hidden).toBe(false);
  });

  it('recognises every active run screen and keeps result screens held during a name choice or score post', () => {
    for (const state of ['playing', 'paused', 'duel-run', 'duel-paused', 'quick']) {
      expect(isInRunScreen(state), state).toBe(true);
      expect(canShowUpdateLine(state), state).toBe(false);
    }
    expect(canShowUpdateLine('menu')).toBe(true);
    expect(canShowUpdateLine('gameover')).toBe(true);
    expect(isCardResultScreen('gameover')).toBe(true);
    expect(isCardResultScreen('clear')).toBe(true);
    expect(isCardResultScreen('fail')).toBe(true);
    expect(isCardResultScreen('menu')).toBe(false);
    expect(isCardResultScreen('duel-win')).toBe(false);
    expect(isCardResultScreen('settings')).toBe(false);

    const line = makeLine();
    const storage = makeStorage();
    const worker = waitingWorker();
    const notice = new UpdateNotice({
      doc: document,
      line,
      storage,
      currentBuildId: 'build-a',
      controllerChangeTarget: null,
      reload: vi.fn(),
      initialScreen: 'gameover',
    });
    // SAVE or SKIP is still open on the result card: the prompt must wait.
    notice.setHold('name', true);
    expect(notice.announce(worker, 'build-b')).toBe(false);
    expect(line.hidden).toBe(true);
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBeNull();
    line.click();
    expect(worker.postMessage).not.toHaveBeenCalled();

    // SAVE was chosen and the score post is now in flight: still not a safe point.
    notice.setHold('submit', true);
    notice.setHold('name', false);
    expect(line.hidden).toBe(true);
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBeNull();

    // The post settled: the result screen is safe and the line shows once.
    notice.setHold('submit', false);
    expect(line.hidden).toBe(false);
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBe('build-b');

    // A late hold hides it again and a clean release brings it back.
    notice.setHold('submit', true);
    expect(line.hidden).toBe(true);
    notice.setHold('submit', false);
    expect(line.hidden).toBe(false);
  });

  it('never reloads into a started run after the update line was tapped on Home', () => {
    const line = makeLine();
    const controllerChange = fakeControllerChange();
    const reload = vi.fn();
    const worker = waitingWorker();
    const notice = new UpdateNotice({
      doc: document,
      line,
      storage: makeStorage(),
      currentBuildId: 'build-a',
      controllerChangeTarget: controllerChange.target,
      reload,
      initialScreen: 'menu',
    });
    notice.announce(worker, 'build-b');
    expect(line.hidden).toBe(false);

    line.click();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });

    // The worker activates after the player has already started a run.
    notice.setScreen('playing');
    controllerChange.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();

    // A pause, death and result flow still do not reload the page.
    notice.setScreen('paused');
    expect(reload).not.toHaveBeenCalled();
    notice.setScreen('gameover');
    notice.setHold('name', true);
    expect(reload).not.toHaveBeenCalled();
    notice.setHold('name', false);
    expect(reload).not.toHaveBeenCalled();

    // An in-flight score post on Home also delays the reload until it settles.
    notice.setHold('submit', true);
    notice.setScreen('menu');
    expect(reload).not.toHaveBeenCalled();
    notice.setHold('submit', false);
    expect(reload).toHaveBeenCalledTimes(1);

    // Never more than one reload, whatever fires next.
    controllerChange.fire('controllerchange');
    line.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('shows no line when there is no waiting worker', () => {
    const line = makeLine();
    const storage = makeStorage();
    const reload = vi.fn();
    const controllerChange = fakeControllerChange();
    const notice = new UpdateNotice({
      doc: document,
      line,
      storage,
      currentBuildId: 'build-a',
      controllerChangeTarget: controllerChange.target,
      reload,
    });
    expect(line.hidden).toBe(true);
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBeNull();
    controllerChange.fire('controllerchange');
    line.click();
    expect(reload).not.toHaveBeenCalled();
  });

  it('never shows the same waiting build twice before the reload lands', () => {
    const line = makeLine();
    const storage = makeStorage();
    const first = new UpdateNotice({
      doc: document,
      line,
      storage,
      currentBuildId: 'build-a',
      controllerChangeTarget: null,
      reload: vi.fn(),
    });
    first.announce(waitingWorker(), 'build-b');
    expect(line.hidden).toBe(false);
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBe('build-b');

    // Manual reload of the old build: the stored waiting id suppresses a repeat.
    line.hidden = true;
    const second = new UpdateNotice({
      doc: document,
      line,
      storage,
      currentBuildId: 'build-a',
      controllerChangeTarget: null,
      reload: vi.fn(),
    });
    expect(second.announce(waitingWorker(), 'build-b')).toBe(false);
    expect(line.hidden).toBe(true);
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBe('build-b');
  });

  it('activates a waiting worker that matches the page build, without a line or reload', () => {
    const line = makeLine();
    const storage = makeStorage({ [UPDATE_SHOWN_KEY]: 'build-b' });
    const reload = vi.fn();
    const controllerChange = fakeControllerChange();
    const worker = waitingWorker();
    const updated = new UpdateNotice({
      doc: document,
      line,
      storage,
      currentBuildId: 'build-b',
      controllerChangeTarget: controllerChange.target,
      reload,
    });

    expect(updated.announce(worker, 'build-b')).toBe(false);
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(line.hidden).toBe(true);
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBeNull();
    expect(reload).not.toHaveBeenCalled();

    controllerChange.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();

    // A repeated announcement for the same build does not send a second message.
    expect(updated.announce(worker, 'build-b')).toBe(false);
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
  });

  it('clears the stored build after the reload and shows no repeat line after the update', () => {
    const line = makeLine();
    const storage = makeStorage({ [UPDATE_SHOWN_KEY]: 'build-b' });
    const updated = new UpdateNotice({
      doc: document,
      line,
      storage,
      currentBuildId: 'build-b',
      controllerChangeTarget: null,
      reload: vi.fn(),
    });
    expect(storage.getItem(UPDATE_SHOWN_KEY)).toBeNull();
    expect(line.hidden).toBe(true);

    // The new build is current, so a stale message for it never shows a line.
    expect(updated.announce(waitingWorker(), 'build-b')).toBe(false);
    expect(line.hidden).toBe(true);
  });
});
