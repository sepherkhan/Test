/**
 * Hidden DEV panel (7 taps on the version line).
 *
 * This module owns every DEV panel element, listener and message. It is only
 * called when DEV_TOOLS_ENABLED is true, so the release build drops the module
 * and all cheat strings when VITE_DEV_TOOLS is off.
 */

import { encodeSaveCode, importSaveCode } from '../backupCode';
import { applyCheatCode, CHEAT_CODES } from '../cheats';
import { DEV_TOOLS_ENABLED } from '../config/flags';

interface CheatListEntry {
  code: string;
  description: string;
}

/** Taps on the version row needed to reveal the DEV panel. */
const DEV_TAPS = 7;

type DevMessageState = '' | 'ok' | 'error' | 'warn';

function patternText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof RegExp) return value.source.replace(/^\^/, '').replace(/\$$/, '');
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

/** Read CHEAT_CODES without assuming one exact shape. */
function collectCheatCodes(raw: unknown): CheatListEntry[] {
  const source: unknown[] = [];
  if (Array.isArray(raw)) {
    source.push(...raw);
  } else if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value === 'string') source.push({ code: key, description: value });
      else if (value && typeof value === 'object') {
        const rec = value as Record<string, unknown>;
        source.push({ ...rec, id: rec.id ?? key });
      }
    }
  }

  const out: CheatListEntry[] = [];
  const seen = new Set<string>();
  for (const item of source) {
    if (typeof item === 'string') {
      const code = item.trim();
      const key = code.toLowerCase();
      if (code && !seen.has(key)) {
        seen.add(key);
        out.push({ code, description: '' });
      }
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const codeRaw =
      rec.code ?? rec.example ?? rec.pattern ?? rec.match ?? rec.trigger ?? rec.input ?? rec.value ?? rec.label ?? rec.name ?? rec.id;
    const descRaw = rec.description ?? rec.desc ?? rec.text ?? rec.hint ?? rec.effect ?? rec.blurb ?? rec.note ?? rec.label ?? rec.name ?? '';
    const code = patternText(codeRaw).trim();
    const description = typeof descRaw === 'string' ? descRaw.trim() : patternText(descRaw).trim();
    const key = code.toLowerCase();
    if (!code || seen.has(key)) continue;
    seen.add(key);
    out.push({ code, description });
  }
  return out;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

export interface DevPanelHandlers {
  onDataChanged: () => void;
  onBackupDone?: () => void;
  copyCode: (code: string, textarea: HTMLTextAreaElement) => Promise<boolean>;
}

export interface DevPanelController {
  reset(): void;
}

export function installDevPanel(
  versionRow: HTMLElement,
  signal: AbortSignal,
  handlers: DevPanelHandlers,
): DevPanelController {
  if (!DEV_TOOLS_ENABLED) return { reset() {} };

  const devPanel = byId<HTMLElement>('dev-panel');
  const btnDevClose = byId<HTMLButtonElement>('btn-dev-close');
  const devCheatInput = byId<HTMLInputElement>('dev-cheat-input');
  const btnDevApply = byId<HTMLButtonElement>('btn-dev-apply');
  const devCheatMsg = byId('dev-cheat-msg');
  const devCodeList = byId('dev-code-list');
  const btnDevExport = byId<HTMLButtonElement>('btn-dev-export');
  const devExportWrap = byId('dev-export-wrap');
  const devExportCode = byId<HTMLTextAreaElement>('dev-export-code');
  const btnDevCopy = byId<HTMLButtonElement>('btn-dev-copy');
  const devCopyMsg = byId('dev-copy-msg');
  const devImportInput = byId<HTMLTextAreaElement>('dev-import-input');
  const btnDevImport = byId<HTMLButtonElement>('btn-dev-import');
  const devImportMsg = byId('dev-import-msg');

  let versionTaps = 0;

  devPanel.hidden = true;

  function setDevMessage(el: HTMLElement, text: string, state: DevMessageState): void {
    el.textContent = text;
    if (state) el.dataset.state = state;
    else delete el.dataset.state;
  }

  function renderCodeList(): void {
    const entries = collectCheatCodes(CHEAT_CODES);
    devCodeList.textContent = '';
    if (entries.length === 0) {
      const li = document.createElement('li');
      li.className = 'dev-code dev-code--empty';
      li.textContent = 'No codes available.';
      devCodeList.appendChild(li);
      return;
    }
    for (const entry of entries) {
      const li = document.createElement('li');
      li.className = 'dev-code';
      const code = document.createElement('code');
      code.className = 'dev-code__code';
      code.textContent = entry.code;
      li.appendChild(code);
      if (entry.description) {
        const desc = document.createElement('span');
        desc.className = 'dev-code__desc';
        desc.textContent = entry.description;
        li.appendChild(desc);
      }
      devCodeList.appendChild(li);
    }
  }

  function tapVersion(): void {
    if (!DEV_TOOLS_ENABLED) return;
    if (!devPanel.hidden) return;
    versionTaps += 1;
    if (versionTaps < DEV_TAPS) return;
    versionTaps = 0;
    devPanel.hidden = false;
    devCheatInput.value = '';
    setDevMessage(devCheatMsg, '', '');
    try {
      devCheatInput.focus();
    } catch {
      /* Ignore focus failures. */
    }
  }

  function closeDev(): void {
    devPanel.hidden = true;
    versionTaps = 0;
  }

  function reset(): void {
    closeDev();
    devCheatInput.value = '';
    devImportInput.value = '';
    devExportCode.value = '';
    devExportWrap.hidden = true;
    setDevMessage(devCheatMsg, '', '');
    setDevMessage(devCopyMsg, '', '');
    setDevMessage(devImportMsg, '', '');
  }

  function applyCheat(): void {
    const raw = devCheatInput.value;
    let result: { ok: boolean; message: string };
    try {
      result = applyCheatCode(raw);
    } catch {
      result = { ok: false, message: 'Cheat code failed. Try again.' };
    }
    const ok = Boolean(result && result.ok);
    const message = String(result?.message ?? '').trim() || (ok ? 'Cheat applied.' : 'Code not recognized.');
    setDevMessage(devCheatMsg, message, ok ? 'ok' : 'error');
    if (ok) {
      devCheatInput.value = '';
      handlers.onDataChanged();
    }
  }

  function exportDevCode(): void {
    let code = '';
    try {
      code = encodeSaveCode();
    } catch {
      code = '';
    }
    if (!code) {
      devExportWrap.hidden = true;
      setDevMessage(devCopyMsg, 'Could not create a backup code.', 'error');
      return;
    }
    devExportCode.value = code;
    devExportWrap.hidden = false;
    setDevMessage(devCopyMsg, 'Backup code ready. Copy it and keep it safe.', 'ok');
    handlers.onBackupDone?.();
    devExportWrap.scrollIntoView({ block: 'nearest' });
  }

  async function copyDevCode(): Promise<void> {
    const code = devExportCode.value;
    if (!code) {
      setDevMessage(devCopyMsg, 'Export a backup code first.', 'error');
      return;
    }
    const copied = await handlers.copyCode(code, devExportCode);
    setDevMessage(
      devCopyMsg,
      copied ? 'Code copied to clipboard.' : 'Clipboard unavailable. The code is selected — copy it manually.',
      copied ? 'ok' : 'warn',
    );
  }

  function importDevCode(): void {
    const raw = devImportInput.value;
    let result: { ok: boolean; message: string };
    try {
      result = importSaveCode(raw);
    } catch {
      result = { ok: false, message: 'Import failed. Check the code and try again.' };
    }
    const ok = Boolean(result && result.ok);
    const message = String(result?.message ?? '').trim() || (ok ? 'Save imported.' : 'Import failed.');
    setDevMessage(devImportMsg, message, ok ? 'ok' : 'error');
    if (ok) {
      devImportInput.value = '';
      handlers.onBackupDone?.();
      handlers.onDataChanged();
    }
  }

  renderCodeList();

  versionRow.addEventListener('click', tapVersion, { signal });
  btnDevClose.addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      closeDev();
    },
    { signal },
  );
  devCheatInput.addEventListener('input', () => setDevMessage(devCheatMsg, '', ''), { signal });
  devCheatInput.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      applyCheat();
    },
    { signal },
  );
  btnDevApply.addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      applyCheat();
    },
    { signal },
  );
  btnDevExport.addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      exportDevCode();
    },
    { signal },
  );
  btnDevCopy.addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      void copyDevCode();
    },
    { signal },
  );
  devImportInput.addEventListener('input', () => setDevMessage(devImportMsg, '', ''), { signal });
  btnDevImport.addEventListener(
    'click',
    (e) => {
      e.preventDefault();
      importDevCode();
    },
    { signal },
  );

  return { reset };
}
