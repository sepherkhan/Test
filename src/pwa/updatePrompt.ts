/**
 * Calm service worker update prompt.
 * Shown when a new worker is waiting and an old worker still controls the page.
 * Nothing reloads until the player taps the reload button.
 */

export const UPDATE_PROMPT_ID = 'sw-update';
export const UPDATE_READY_EN = 'Update ready — tap to reload';
export const UPDATE_READY_ZH = '更新已就绪 — 点击刷新';

export interface WaitingWorkerLike {
  state?: string;
  postMessage(message: unknown): void;
}

export interface ControllerChangeSourceLike {
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions | boolean,
  ): void;
}

export interface UpdatePromptOptions {
  waiting: WaitingWorkerLike;
  doc?: Document;
  controllerChangeTarget?: ControllerChangeSourceLike | null;
  reload?: () => void;
}

/** Show one prompt for a waiting worker. Returns null when a prompt already exists. */
export function showUpdatePrompt(options: UpdatePromptOptions): HTMLElement | null {
  const doc = options.doc ?? document;
  if (!doc.body || doc.getElementById(UPDATE_PROMPT_ID)) return null;

  const el = doc.createElement('div');
  el.id = UPDATE_PROMPT_ID;
  el.className = 'sw-update';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');

  const copy = doc.createElement('div');
  copy.className = 'sw-update__copy';
  const en = doc.createElement('span');
  en.className = 'sw-update__line sw-update__line--en';
  en.lang = 'en';
  en.textContent = UPDATE_READY_EN;
  const zh = doc.createElement('span');
  zh.className = 'sw-update__line sw-update__line--zh';
  zh.lang = 'zh-CN';
  zh.textContent = UPDATE_READY_ZH;
  copy.append(en, zh);

  const button = doc.createElement('button');
  button.id = 'sw-update-reload';
  button.type = 'button';
  button.className = 'sw-update__btn';
  button.innerHTML = '<span class="sw-update__en">RELOAD</span> · <span class="sw-update__zh" lang="zh-CN">刷新</span>';

  let reloaded = false;
  const reload = () => {
    if (reloaded) return;
    reloaded = true;
    if (options.reload) options.reload();
    else window.location.reload();
  };

  button.addEventListener('click', () => {
    if (reloaded || button.disabled) return;
    button.disabled = true;
    const target =
      options.controllerChangeTarget === undefined
        ? typeof navigator !== 'undefined'
          ? navigator.serviceWorker
          : null
        : options.controllerChangeTarget;
    target?.addEventListener('controllerchange', reload, { once: true });
    options.waiting.postMessage({ type: 'SKIP_WAITING' });
    if (options.waiting.state === 'activated') reload();
  });

  el.append(copy, button);
  doc.body.appendChild(el);
  return el;
}
