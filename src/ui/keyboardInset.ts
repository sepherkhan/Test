/**
 * iOS name fields: shrink overlay screens to the visual viewport while the
 * keyboard is open, keep the focused field in view, and let a tap on empty
 * space dismiss the keyboard. CSS keeps these inputs at 16 px or more so iOS
 * does not zoom the page on focus.
 */

const NAME_INPUT_SELECTOR = 'input.set-input, input.name-input';

function isNameInput(target: EventTarget | null): target is HTMLInputElement {
  return target instanceof HTMLInputElement && target.matches(NAME_INPUT_SELECTOR);
}

export function installNameInputKeyboard(signal: AbortSignal): void {
  const app = document.getElementById('app');
  if (!app) return;

  let active: HTMLInputElement | null = null;
  let raf = 0;

  const clear = (): void => {
    if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    raf = 0;
    app.style.removeProperty('--keyboard-inset');
    app.removeAttribute('data-keyboard');
  };

  const sync = (): void => {
    if (!active || document.activeElement !== active) {
      active = null;
      clear();
      return;
    }
    const vv = window.visualViewport;
    const covered = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    const keyboard = covered > 80 ? covered : 0;
    if (keyboard > 0) {
      app.style.setProperty('--keyboard-inset', `${keyboard}px`);
      app.setAttribute('data-keyboard', 'open');
    } else {
      app.style.removeProperty('--keyboard-inset');
      app.removeAttribute('data-keyboard');
    }
    if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
    if (typeof requestAnimationFrame === 'function') {
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (active && document.activeElement === active) {
          active.scrollIntoView({ block: 'center', inline: 'nearest' });
        }
      });
    }
  };

  document.addEventListener(
    'focusin',
    (event) => {
      if (!isNameInput(event.target)) return;
      active = event.target;
      sync();
    },
    { signal },
  );
  document.addEventListener(
    'focusout',
    (event) => {
      if (event.target !== active) return;
      active = null;
      clear();
    },
    { signal },
  );
  // A tap on empty space closes the keyboard. Buttons and fields keep their own behavior.
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!active) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target === active || target.closest('button, a, label, input, textarea, select')) return;
      active.blur();
    },
    { signal, passive: true },
  );

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', sync, { signal });
    window.visualViewport.addEventListener('scroll', sync, { signal });
  }
  window.addEventListener('resize', sync, { signal });
}
