// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  UPDATE_PROMPT_ID,
  UPDATE_READY_EN,
  UPDATE_READY_ZH,
  showUpdatePrompt,
} from '../src/pwa/updatePrompt';

function fakeControllerChange() {
  const listeners = new Map<string, EventListener>();
  return {
    target: {
      addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
        if (typeof listener === 'function') listeners.set(type, listener);
      },
    },
    fire(type: string) {
      listeners.get(type)?.(new Event(type));
    },
  };
}

describe('service worker update prompt', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows one calm EN/ZH line and reloads only after the button calls skipWaiting', () => {
    const posted: unknown[] = [];
    const reload = vi.fn();
    const controllerChange = fakeControllerChange();
    const waiting = {
      state: 'installed',
      postMessage: (message: unknown) => posted.push(message),
    };

    const prompt = showUpdatePrompt({
      waiting,
      doc: document,
      controllerChangeTarget: controllerChange.target,
      reload,
    });

    expect(prompt).not.toBeNull();
    expect(prompt?.textContent).toContain(UPDATE_READY_EN);
    expect(prompt?.textContent).toContain(UPDATE_READY_ZH);
    expect(UPDATE_READY_EN).toBe('Update ready — tap to reload');
    expect(UPDATE_READY_ZH).toBe('更新已就绪 — 点击刷新');
    expect(document.querySelectorAll(`#${UPDATE_PROMPT_ID}`)).toHaveLength(1);
    expect(
      showUpdatePrompt({ waiting, doc: document, controllerChangeTarget: null, reload }),
      'a second prompt is never added',
    ).toBeNull();
    expect(reload).not.toHaveBeenCalled();
    expect(posted).toEqual([]);

    const button = prompt?.querySelector<HTMLButtonElement>('#sw-update-reload');
    expect(button).not.toBeNull();
    button?.click();

    expect(posted).toEqual([{ type: 'SKIP_WAITING' }]);
    expect(reload, 'no reload until the new worker takes control').not.toHaveBeenCalled();

    controllerChange.fire('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('never auto reloads when a new worker is waiting before the player taps', () => {
    const reload = vi.fn();
    const controllerChange = fakeControllerChange();
    const waiting = { state: 'installed', postMessage: vi.fn() };

    const prompt = showUpdatePrompt({
      waiting,
      doc: document,
      controllerChangeTarget: controllerChange.target,
      reload,
    });
    expect(prompt).not.toBeNull();
    expect(reload).not.toHaveBeenCalled();

    // A controllerchange from somewhere else must not reload the page.
    controllerChange.fire('controllerchange');
    expect(reload).not.toHaveBeenCalled();
  });
});
