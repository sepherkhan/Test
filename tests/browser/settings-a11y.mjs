#!/usr/bin/env node
/**
 * Browser accessibility check for the Settings screen on small phones with large text.
 *
 * Viewports: 320x568 and 375x667, language zh, text size Large ("l").
 * Opens Settings from the home screen and checks:
 * 1. Each expected control is reachable: 平静模式 (Calm Play),
 *    字号 (text size), 更高对比度 (higher contrast), backup (real DOM label 导出备份码),
 *    restore (real DOM label 导入备份码), and the close control (#btn-settings-close, label 返回).
 * 2. Each control has an accessible name from its DOM label, a screen-reader role, and a
 *    readable state (checked, pressed, expanded or enabled).
 * 3. Each control box is at least 44x44 px. Failures print the exact size and rect.
 * 4. No control is hidden behind another element, off the screen edge, clipped by an ancestor,
 *    and the page does not scroll sideways.
 * 5. Toggling 平静模式 keeps focus and saves after a reload. Toggling 平静模式 is checked on and off
 *    at both sizes.
 * 6. Reduce Motion has no in-game control. The shipped Help text says the game follows the
 *    device setting, so with the device setting on, #settings-rm-note must show the note about
 *    the device Reduce Motion setting; with it off, the note must be hidden.
 *
 * Run after `npm run build`: node tests/browser/settings-a11y.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/index.html is missing. Run `npm run build` first.');
  process.exit(1);
}

function libEnv() {
  const env = { ...process.env };
  const libRoot = '/tmp/neon-libs';
  const libDir = path.join(libRoot, 'usr', 'lib', 'x86_64-linux-gnu');
  if (!env.LD_LIBRARY_PATH && fs.existsSync(path.join(libDir, 'libglib-2.0.so.0'))) {
    env.LD_LIBRARY_PATH = [libDir, path.join(libRoot, 'lib', 'x86_64-linux-gnu')].join(':');
  }
  if (!env.FONTCONFIG_FILE && fs.existsSync(path.join(libRoot, 'usr', 'share', 'fonts'))) {
    const conf = '/tmp/neon-fonts.conf';
    const cache = '/tmp/neon-fc-cache';
    try {
      fs.mkdirSync(cache, { recursive: true });
      if (!fs.existsSync(conf)) {
        fs.writeFileSync(
          conf,
          `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig><dir>${libRoot}/usr/share/fonts</dir><cachedir>${cache}</cachedir><include ignore_missing="yes">/etc/fonts/conf.d</include></fontconfig>\n`,
        );
      }
      env.FONTCONFIG_FILE = conf;
    } catch {
      /* Fonts stay as available. */
    }
  }
  return env;
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

const PORT = Number(process.env.SETTINGS_A11Y_PORT || (await freePort()));
const base = `http://127.0.0.1:${PORT}`;
const server = spawn(
  process.execPath,
  [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
  { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: libEnv() },
);
let serverLog = '';
server.stdout.on('data', (d) => (serverLog += d.toString()));
server.stderr.on('data', (d) => (serverLog += d.toString()));
async function waitForServer() {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error(`vite dev server exited early:\n${serverLog}`);
    try {
      const res = await fetch(base + '/', { cache: 'no-store' });
      if (res.ok) return;
    } catch {
      /* Keep waiting. */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`vite dev server did not start:\n${serverLog}`);
}
await waitForServer();

const VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
];

const TX = {
  lang: 'zh',
  calm: '平静模式',
  reduce: '减少动态效果',
  textSize: '字号',
  textSmall: '小',
  textMedium: '中',
  textLarge: '大',
  contrast: '更高对比度',
  backupGroup: '备份',
  exportLabel: '导出备份码',
  importLabel: '导入备份码',
  close: '返回',
};

let checks = 0;
const failures = [];
const knownRedFailures = [];

function addFailure(message, knownRed = false) {
  failures.push(message);
  if (knownRed) knownRedFailures.push(message);
}

function norm(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function formatInfo(info) {
  if (!info || info.missing) return 'size=0x0 rect=null';
  const r = info.rect;
  return `size=${r.width.toFixed(2)}x${r.height.toFixed(2)} rect=${JSON.stringify(r)}`;
}

function expectControl(cond, scope, spec, info, reason, opts = {}) {
  checks++;
  if (cond) return true;
  const selector = spec.selector ? ` [${spec.selector}]` : '';
  addFailure(`[${scope}] ${spec.name}${selector}: ${reason} | ${formatInfo(info)}`, opts.knownRed === true);
  return false;
}

function expectPlain(cond, scope, reason) {
  checks++;
  if (cond) return true;
  addFailure(`[${scope}] ${reason}`);
  return false;
}

const CONTROL_SPECS = [
  {
    key: 'calm',
    name: '平静模式 (Calm Play)',
    selector: '#set-calm-play',
    role: 'checkbox',
    stateType: 'checked',
    labelSelector: 'label[for="set-calm-play"]',
  },
  {
    key: 'contrast',
    name: '更高对比度 (higher contrast)',
    selector: '#set-contrast',
    role: 'checkbox',
    stateType: 'checked',
    labelSelector: 'label[for="set-contrast"]',
  },
  {
    key: 'text-s',
    name: '字号 (text size) > 小',
    selector: '#set-text-s',
    role: 'button',
    stateType: 'pressed',
    expectedPressed: false,
    groupLabel: TX.textSize,
    visibleTextExpected: TX.textSmall,
  },
  {
    key: 'text-m',
    name: '字号 (text size) > 中',
    selector: '#set-text-m',
    role: 'button',
    stateType: 'pressed',
    expectedPressed: false,
    groupLabel: TX.textSize,
    visibleTextExpected: TX.textMedium,
  },
  {
    key: 'text-l',
    name: '字号 (text size) > 大',
    selector: '#set-text-l',
    role: 'button',
    stateType: 'pressed',
    expectedPressed: true,
    groupLabel: TX.textSize,
    visibleTextExpected: TX.textLarge,
  },
  {
    key: 'backup',
    name: '备份 (backup: 导出备份码)',
    selector: '#set-export-btn',
    role: 'button',
    stateType: 'expanded',
    labelSelector: '#set-export-label',
  },
  {
    key: 'restore',
    name: '恢复 (restore: 导入备份码)',
    selector: '#set-import-btn',
    role: 'button',
    stateType: 'expanded',
    labelSelector: '#set-import-label',
  },
  {
    key: 'close',
    name: '返回 (close control)',
    selector: '#btn-settings-close',
    role: 'button',
    stateType: 'enabled',
    labelFromAria: true,
  },
];

async function openSettingsFromHome(page) {
  await page.waitForFunction(
    () => !!window.__neonDodge && document.getElementById('app')?.dataset.state === 'menu',
    null,
    { timeout: 15_000 },
  );
  await page.locator('#btn-settings').click();
  await page.waitForFunction(
    () =>
      !!window.__neonDodge &&
      window.__neonDodge.debugState().screen === 'settings' &&
      document.getElementById('screen-settings')?.classList.contains('show'),
    null,
    { timeout: 10_000 },
  );
  await page.waitForTimeout(350);
}

async function scrollControlIntoView(page, selector) {
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return;
    const body = document.getElementById('set-body');
    if (body && body.contains(el)) el.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, selector);
  await page.waitForTimeout(60);
}

async function inspectControl(page, selector, testFocus = true) {
  return page.evaluate(
    ({ sel, testFocus: doFocus }) => {
      const el = document.querySelector(sel);
      if (!el) return { missing: true };
      const normText = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
      const round = (n) => Math.round(n * 100) / 100;
      const rectObj = (r) => ({
        left: round(r.left),
        top: round(r.top),
        right: round(r.right),
        bottom: round(r.bottom),
        width: round(r.width),
        height: round(r.height),
      });
      const body = document.getElementById('set-body');
      const r = el.getBoundingClientRect();
      const rect = rectObj(r);
      const cs = getComputedStyle(el);
      const hiddenAncestor = el.closest('[hidden]') !== null;
      const visible =
        cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 && !hiddenAncestor;

      let labelForText = '';
      if (el.id) {
        for (const label of document.querySelectorAll('label')) {
          if (label.htmlFor === el.id) {
            const txt = normText(label.textContent);
            if (txt) labelForText = txt;
          }
        }
      }

      const explicitRole = el.getAttribute('role') || '';
      let implicitRole = '';
      if (el.tagName === 'BUTTON') implicitRole = 'button';
      else if (el.tagName === 'A') implicitRole = 'link';
      else if (el.tagName === 'INPUT') {
        if (el.type === 'checkbox') implicitRole = 'checkbox';
        else if (el.type === 'radio') implicitRole = 'radio';
        else if (el.type === 'range') implicitRole = 'slider';
        else implicitRole = 'textbox';
      } else if (el.tagName === 'SELECT') implicitRole = 'combobox';
      else if (el.tagName === 'TEXTAREA') implicitRole = 'textbox';

      const bodyRect = body ? body.getBoundingClientRect() : null;
      const inBody = body && body.contains(el) && bodyRect
        ? {
            bodyRect: rectObj(bodyRect),
            inside:
              r.left >= bodyRect.left - 1 &&
              r.right <= bodyRect.right + 1 &&
              r.top >= bodyRect.top - 1 &&
              r.bottom <= bodyRect.bottom + 1,
          }
        : null;

      const clippedBy = [];
      for (let ancestor = el.parentElement; ancestor && ancestor !== document.documentElement; ancestor = ancestor.parentElement) {
        const acs = getComputedStyle(ancestor);
        if (acs.overflowX === 'visible' && acs.overflowY === 'visible') continue;
        const ar = ancestor.getBoundingClientRect();
        const clipped = {
          left: acs.overflowX !== 'visible' && r.left < ar.left - 1,
          right: acs.overflowX !== 'visible' && r.right > ar.right + 1,
          top: acs.overflowY !== 'visible' && r.top < ar.top - 1,
          bottom: acs.overflowY !== 'visible' && r.bottom > ar.bottom + 1,
        };
        if (clipped.left || clipped.right || clipped.top || clipped.bottom) {
          clippedBy.push({
            id: ancestor.id || String(ancestor.className || ancestor.tagName),
            overflow: [acs.overflowX, acs.overflowY],
            rect: rectObj(ar),
            sides: clipped,
          });
        }
      }

      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const topEl = document.elementFromPoint(cx, cy);
      const hitEl = topEl
        ? topEl.id || `${topEl.tagName}${topEl.className ? '.' + String(topEl.className).split(/\s+/)[0] : ''}`
        : null;
      const offScreen = {
        left: r.left < -0.5,
        right: r.right > window.innerWidth + 0.5,
        top: r.top < -0.5,
        bottom: r.bottom > window.innerHeight + 0.5,
      };
      const viewport = { width: window.innerWidth, height: window.innerHeight };

      let focusable = null;
      if (doFocus) {
        el.focus({ preventScroll: true });
        focusable = document.activeElement === el;
        el.blur();
      }

      const scroll = {
        sw: el.scrollWidth,
        cw: el.clientWidth,
        sh: el.scrollHeight,
        ch: el.clientHeight,
      };

      return {
        missing: false,
        id: el.id || '',
        tag: el.tagName,
        type: el.type || '',
        rect,
        viewport,
        visible,
        hiddenAncestor,
        focusable,
        disabled: el.disabled === true || el.getAttribute('aria-disabled') === 'true',
        tabIndex: el.tabIndex,
        domRole: explicitRole || implicitRole,
        ariaLabel: normText(el.getAttribute('aria-label')),
        ariaLabelledby: el.getAttribute('aria-labelledby') || '',
        labelForText,
        visibleText: normText(el.textContent),
        childText: normText(el.querySelector('span')?.textContent ?? el.textContent),
        checked: typeof el.checked === 'boolean' ? el.checked : null,
        pressed: el.getAttribute('aria-pressed'),
        expanded: el.getAttribute('aria-expanded'),
        scroll,
        inBody,
        inBodyOk: inBody ? inBody.inside : true,
        offScreen,
        clippedBy,
        hitOk:
          !!topEl &&
          !hiddenAncestor &&
          !(offScreen.left || offScreen.right || offScreen.top || offScreen.bottom) &&
          (topEl === el || el.contains(topEl)),
        hitEl,
        hitPoint: { x: round(cx), y: round(cy) },
      };
    },
    { sel: selector, testFocus },
  );
}

async function snapshotRoleName(page, selector) {
  let snap = '';
  try {
    snap = await page.locator(selector).ariaSnapshot();
  } catch (err) {
    snap = `ERR:${err && err.message ? err.message : String(err)}`;
  }
  const m = /^- (\S+) "([^"]*)"/m.exec(snap.trim());
  return { snap, role: m ? m[1] : '', name: m ? m[2] : '' };
}

async function checkControl(page, scope, spec, opts = {}) {
  await scrollControlIntoView(page, spec.selector);
  const info = await inspectControl(page, spec.selector);
  if (info.missing) {
    expectControl(
      false,
      scope,
      spec,
      null,
      `control ${spec.selector} is missing from the DOM`,
      { knownRed: opts.knownRed === true },
    );
    return null;
  }

  expectControl(
    info.visible && !info.hiddenAncestor && info.focusable === true,
    scope,
    spec,
    info,
    `not reachable: visible=${info.visible} hiddenAncestor=${info.hiddenAncestor} focusable=${info.focusable} tabIndex=${info.tabIndex}`,
  );

  expectControl(
    info.rect.width >= 44 - 0.01 && info.rect.height >= 44 - 0.01,
    scope,
    spec,
    info,
    `box is smaller than 44x44 px (got ${info.rect.width.toFixed(2)} wide x ${info.rect.height.toFixed(2)} tall)`,
  );

  expectControl(
    info.hitOk,
    scope,
    spec,
    info,
    `hidden behind another element or not hit at center (${info.hitPoint.x},${info.hitPoint.y}): elementFromPoint=${JSON.stringify(info.hitEl)}`,
  );

  expectControl(
    !info.offScreen.left && !info.offScreen.right && !info.offScreen.top && !info.offScreen.bottom && info.inBodyOk,
    scope,
    spec,
    info,
    `off the screen edge or clipped by Settings body: offScreen=${JSON.stringify(info.offScreen)} body=${JSON.stringify(info.inBody)} viewport=${JSON.stringify(info.viewport)}`,
  );

  const contentClipped = info.scroll.sw > info.scroll.cw + 1 || info.scroll.sh > info.scroll.ch + 1;
  expectControl(
    !contentClipped && info.clippedBy.length === 0,
    scope,
    spec,
    info,
    `clipped: scroll=${info.scroll.sw}x${info.scroll.sh} client=${info.scroll.cw}x${info.scroll.ch} clippedBy=${JSON.stringify(info.clippedBy)}`,
  );

  const aom = await snapshotRoleName(page, spec.selector);
  expectControl(
    aom.role === spec.role,
    scope,
    spec,
    info,
    `screen-reader role is ${JSON.stringify(aom.role)}, expected ${JSON.stringify(spec.role)} (snapshot=${JSON.stringify(aom.snap)})`,
  );

  let labelOk = false;
  let labelDesc = '';
  if (spec.groupLabel) {
    const own = info.childText;
    labelOk = !!spec.groupLabel && !!own && aom.name.includes(spec.groupLabel) && aom.name.includes(own);
    labelDesc = `group label ${JSON.stringify(spec.groupLabel)} and button text ${JSON.stringify(own)}`;
  } else if (spec.labelFromAria) {
    labelOk = !!info.ariaLabel && aom.name === info.ariaLabel;
    labelDesc = `aria-label ${JSON.stringify(info.ariaLabel)}`;
  } else {
    let labelText = '';
    if (spec.labelSelector) {
      const raw = await page.locator(spec.labelSelector).first().textContent().catch(() => null);
      labelText = norm(raw);
    } else if (info.labelForText) {
      labelText = info.labelForText;
    } else if (info.ariaLabel) {
      labelText = info.ariaLabel;
    }
    labelOk = !!labelText && aom.name.includes(labelText);
    labelDesc = `DOM label ${JSON.stringify(labelText)}`;
  }
  expectControl(
    labelOk,
    scope,
    spec,
    info,
    `accessible name is ${JSON.stringify(aom.name)}, does not include/equal its ${labelDesc} (aria-label=${JSON.stringify(info.ariaLabel)}, aria-labelledby=${JSON.stringify(info.ariaLabelledby)}, snapshot=${JSON.stringify(aom.snap)})`,
  );

  if (spec.groupLabel) {
    expectControl(
      aom.name.includes(spec.groupLabel),
      scope,
      spec,
      info,
      `accessible name is ${JSON.stringify(aom.name)}, does not include group label ${JSON.stringify(spec.groupLabel)} (snapshot=${JSON.stringify(aom.snap)})`,
    );
  }

  if (spec.visibleTextExpected) {
    expectControl(
      info.childText === spec.visibleTextExpected,
      scope,
      spec,
      info,
      `visible label text is ${JSON.stringify(info.childText)}, expected ${JSON.stringify(spec.visibleTextExpected)}`,
    );
  }

  if (spec.stateType === 'checked') {
    const stateWord = info.checked ? '开' : '关';
    expectControl(
      info.checked !== null && aom.name.includes(stateWord) && info.ariaLabel.includes(stateWord),
      scope,
      spec,
      info,
      `checkbox state is not readable: checked=${info.checked} aria-label=${JSON.stringify(info.ariaLabel)} snapshot=${JSON.stringify(aom.snap)}`,
    );
  } else if (spec.stateType === 'pressed') {
    const pressedOk =
      info.pressed === 'true' ||
      info.pressed === 'false';
    const expectedOk = typeof spec.expectedPressed === 'boolean' ? info.pressed === String(spec.expectedPressed) : pressedOk;
    expectControl(
      pressedOk && expectedOk,
      scope,
      spec,
      info,
      `pressed state is ${JSON.stringify(info.pressed)}, expected ${JSON.stringify(typeof spec.expectedPressed === 'boolean' ? String(spec.expectedPressed) : 'true or false')}`,
    );
  } else if (spec.stateType === 'expanded') {
    expectControl(
      info.expanded === 'true' || info.expanded === 'false',
      scope,
      spec,
      info,
      `expanded state is ${JSON.stringify(info.expanded)} (expected true or false)`,
    );
  } else if (spec.stateType === 'enabled') {
    expectControl(
      info.disabled === false,
      scope,
      spec,
      info,
      `action button is disabled=${info.disabled}`,
    );
  }

  if (opts.knownRed === true && opts.knownRedNote) {
    // Evidence only: keep the real failure above.
  }

  return info;
}

async function checkTextSizeGroup(page, scope) {
  const selector = '#settings-display .set-row--textsize .set-textsize[role="group"]';
  await scrollControlIntoView(page, '#set-text-size-label');
  const info = await page.evaluate((sel) => {
    const group = document.querySelector(sel);
    const label = document.getElementById('set-text-size-label');
    if (!group || !label) return { missing: true };
    const r = group.getBoundingClientRect();
    return {
      missing: false,
      labelText: String(label.textContent ?? '').replace(/\s+/g, ' ').trim(),
      labelledby: group.getAttribute('aria-labelledby') || '',
      labelId: label.id,
      rect: {
        left: Math.round(r.left * 100) / 100,
        top: Math.round(r.top * 100) / 100,
        right: Math.round(r.right * 100) / 100,
        bottom: Math.round(r.bottom * 100) / 100,
        width: Math.round(r.width * 100) / 100,
        height: Math.round(r.height * 100) / 100,
      },
    };
  }, selector);
  const spec = { name: '字号 (text size) group', selector };
  if (info.missing) {
    expectControl(false, scope, spec, null, 'text size group or label is missing from the DOM');
    return;
  }
  const aom = await snapshotRoleName(page, selector);
  expectControl(aom.role === 'group', scope, spec, info, `screen-reader role is ${JSON.stringify(aom.role)}, expected "group" (snapshot=${JSON.stringify(aom.snap)})`);
  expectControl(
    info.labelText === TX.textSize && info.labelledby.split(/\s+/).includes(info.labelId) && aom.name === TX.textSize,
    scope,
    spec,
    info,
    `accessible name is ${JSON.stringify(aom.name)}, expected ${JSON.stringify(TX.textSize)} from label ${JSON.stringify(info.labelText)} (aria-labelledby=${JSON.stringify(info.labelledby)}, snapshot=${JSON.stringify(aom.snap)})`,
  );
}

async function findReduceMotionControl(page) {
  return page.evaluate(() => {
    const root = document.getElementById('screen-settings');
    if (!root) return { candidates: [], note: null };
    const normText = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
    const namesFor = (el) => {
      const out = [];
      const aria = el.getAttribute('aria-label');
      if (aria) out.push(aria);
      const labelledby = el.getAttribute('aria-labelledby');
      if (labelledby) {
        for (const id of labelledby.split(/\s+/)) {
          const node = document.getElementById(id);
          if (node) out.push(node.textContent);
        }
      }
      if (el.id) {
        for (const label of document.querySelectorAll('label')) {
          if (label.htmlFor === el.id) out.push(label.textContent);
        }
      }
      const wrap = el.closest('label');
      if (wrap) out.push(wrap.textContent);
      if (el.matches('button, a[href]')) out.push(el.textContent);
      return out.map(normText).filter(Boolean);
    };
    const controls = Array.from(
      root.querySelectorAll(
        'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="checkbox"], [role="switch"], [role="slider"], [role="radio"]',
      ),
    );
    const candidates = [];
    for (const el of controls) {
      if (el.closest('#help-sheet')) continue;
      const names = namesFor(el);
      if (!names.some((n) => /减少动态效果|Reduce Motion/i.test(n))) continue;
      const idx = candidates.length;
      el.setAttribute('data-a11y-reduce', String(idx));
      const r = el.getBoundingClientRect();
      candidates.push({
        id: el.id || '',
        tag: el.tagName,
        type: el.type || '',
        role: el.getAttribute('role') || '',
        hidden: el.closest('[hidden]') !== null,
        checked: typeof el.checked === 'boolean' ? el.checked : null,
        pressed: el.getAttribute('aria-pressed'),
        expanded: el.getAttribute('aria-expanded'),
        names,
        rect: {
          left: Math.round(r.left * 100) / 100,
          top: Math.round(r.top * 100) / 100,
          right: Math.round(r.right * 100) / 100,
          bottom: Math.round(r.bottom * 100) / 100,
          width: Math.round(r.width * 100) / 100,
          height: Math.round(r.height * 100) / 100,
        },
        selector: `[data-a11y-reduce="${idx}"]`,
      });
    }
    const note = document.getElementById('settings-rm-note');
    let noteInfo = null;
    if (note) {
      const r = note.getBoundingClientRect();
      noteInfo = {
        id: note.id,
        tag: note.tagName,
        hidden: note.hidden,
        role: note.getAttribute('role'),
        ariaLabel: note.getAttribute('aria-label'),
        text: normText(note.textContent),
        rect: {
          left: Math.round(r.left * 100) / 100,
          top: Math.round(r.top * 100) / 100,
          right: Math.round(r.right * 100) / 100,
          bottom: Math.round(r.bottom * 100) / 100,
          width: Math.round(r.width * 100) / 100,
          height: Math.round(r.height * 100) / 100,
        },
      };
    }
    return { candidates, note: noteInfo };
  });
}

async function inspectAfterReloadAndOpen(page, selector) {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 45_000 });
  await openSettingsFromHome(page);
  await scrollControlIntoView(page, selector);
  return inspectControl(page, selector, false);
}

async function toggleCalmAndCheck(page, scope, spec, targetOn, via) {
  await scrollControlIntoView(page, spec.selector);
  const loc = page.locator(spec.selector);
  let info = await inspectControl(page, spec.selector, false);
  if (!info || info.missing) {
    expectControl(false, scope, spec, null, `control ${spec.selector} is missing before toggle`);
    return;
  }
  await loc.focus();
  if (via === 'keyboard') await page.keyboard.press('Space');
  else await loc.click();
  await page.waitForTimeout(160);

  const active = await page.evaluate(() => ({
    id: document.activeElement?.id || '',
    tag: document.activeElement?.tagName || '',
  }));
  info = await inspectControl(page, spec.selector, false);
  const saved = await page.evaluate(() => {
    const readSave = () => {
      try {
        return JSON.parse(localStorage.getItem('neonDodge.save') || 'null');
      } catch {
        return null;
      }
    };
    const save = readSave();
    return {
      mirror: localStorage.getItem('nd.calmPlay'),
      saveCalm: save ? save.calmPlay : undefined,
      saveVersion: save ? save.v : undefined,
    };
  });

  expectControl(
    active.id === spec.selector.replace('#', ''),
    scope,
    spec,
    info,
    `focus lost after toggle: activeElement=${JSON.stringify(active.id || active.tag)}, expected ${JSON.stringify(spec.selector.replace('#', ''))}`,
  );
  expectControl(
    info.checked === targetOn,
    scope,
    spec,
    info,
    `toggle did not set checked=${targetOn} (checked=${info.checked}, aria-label=${JSON.stringify(info.ariaLabel)})`,
  );
  expectControl(
    info.ariaLabel.includes(targetOn ? '开' : '关'),
    scope,
    spec,
    info,
    `accessible state after toggle is not readable: aria-label=${JSON.stringify(info.ariaLabel)}`,
  );
  expectControl(
    saved.saveCalm === targetOn && saved.mirror === String(targetOn),
    scope,
    spec,
    info,
    `change not saved before reload (nd.calmPlay=${JSON.stringify(saved.mirror)}, neonDodge.save.calmPlay=${JSON.stringify(saved.saveCalm)}, saveVersion=${JSON.stringify(saved.saveVersion)})`,
  );

  const after = await inspectAfterReloadAndOpen(page, spec.selector);
  expectControl(
    !after.missing && after.checked === targetOn && after.ariaLabel.includes(targetOn ? '开' : '关'),
    scope,
    spec,
    after,
    `change did not survive reload: checked=${after.missing ? 'missing' : after.checked}, aria-label=${JSON.stringify(after.missing ? '' : after.ariaLabel)}, expected checked=${targetOn}`,
  );
  await expectPlain(
    await page.evaluate(() => document.documentElement.dataset.textSize === 'l' && localStorage.getItem('nd.lang') === 'zh'),
    scope,
    'text size Large or language zh did not survive reload',
  );
}

async function toggleReduceAndCheck(page, scope, spec, targetOn) {
  await scrollControlIntoView(page, spec.selector);
  const loc = page.locator(spec.selector);
  await loc.focus();
  const before = await inspectControl(page, spec.selector, false);
  if (before.missing) {
    expectControl(false, scope, spec, null, 'control is missing before toggle');
    return;
  }
  if (before.tag === 'INPUT' && before.type === 'checkbox') await page.keyboard.press('Space');
  else await loc.click();
  await page.waitForTimeout(160);
  const active = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return {
      matches: !!el && document.activeElement === el,
      id: document.activeElement?.id || '',
      tag: document.activeElement?.tagName || '',
    };
  }, spec.selector);
  const info = await inspectControl(page, spec.selector, false);
  const saved = await page.evaluate(() => {
    try {
      const raw = localStorage.getItem('neonDodge.save');
      const save = raw ? JSON.parse(raw) : null;
      return { reduce: save ? save.reduceMotion : undefined, saveVersion: save ? save.v : undefined };
    } catch {
      return { reduce: undefined, saveVersion: undefined };
    }
  });
  expectControl(
    active.matches,
    scope,
    spec,
    info,
    `focus lost after toggle: activeElement=${JSON.stringify(active.id || active.tag)}, expected the control (${spec.selector})`,
  );
  const stateOn = info.checked !== null ? info.checked === targetOn : info.pressed === String(targetOn);
  expectControl(stateOn, scope, spec, info, `toggle did not set state to ${targetOn} (checked=${info.checked}, pressed=${JSON.stringify(info.pressed)}, aria-label=${JSON.stringify(info.ariaLabel)})`);
  expectControl(saved.reduce === targetOn, scope, spec, info, `change not saved before reload (neonDodge.save.reduceMotion=${JSON.stringify(saved.reduce)}, saveVersion=${JSON.stringify(saved.saveVersion)})`);
  const after = await inspectAfterReloadAndOpen(page, spec.selector);
  const afterOn = after.missing ? false : after.checked !== null ? after.checked === targetOn : after.pressed === String(targetOn);
  expectControl(
    !after.missing && afterOn,
    scope,
    spec,
    after,
    `change did not survive reload: ${after.missing ? 'missing' : `checked=${after.checked}, pressed=${JSON.stringify(after.pressed)}, aria-label=${JSON.stringify(after.ariaLabel)}`}, expected state ${targetOn}`,
  );
}

let browser = null;
try {
  const { chromium } = await import('playwright');
  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    env: libEnv(),
  });

  for (const vp of VIEWPORTS) {
    const scope = `${vp.width}x${vp.height}`;
    const context = await browser.newContext({
      viewport: vp,
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
    });
    await context.addInitScript(`(() => { try {
      if (!sessionStorage.getItem('__settings_a11y_seeded')) {
        localStorage.clear();
        localStorage.setItem('nd.lang', 'zh');
        localStorage.setItem('nd.set.textSize', 'l');
        localStorage.setItem('nd.seenIntro', 'true');
        localStorage.setItem('nd.tutDone', 'true');
        localStorage.setItem('nd.tour.done', '1');
        localStorage.setItem('nd.bk.done', '1');
        localStorage.setItem('nd.bk.off', '1');
        localStorage.setItem('nd.newsSeen', 'passD-1');
        sessionStorage.setItem('__settings_a11y_seeded', '1');
      }
    } catch (e) {} })();`);
    await context.route('**/api/**', async (route) => {
      const url = route.request().url();
      if (/\/api\/runs\/start(?:[?#].*)?$/.test(url)) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, runId: 'test-run-ticket' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, rows: [], total: 0, rank: 0, best: 0, serverTime: Date.now() }),
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(String(err && err.message ? err.message : err)));

    try {
      await page.goto(base + '/?debug', { waitUntil: 'domcontentloaded', timeout: 45_000 });
      await openSettingsFromHome(page);

      // Seed sanity: language zh and Large text are active.
      const initial = await page.evaluate(() => ({
        htmlText: document.documentElement.dataset.textSize,
        appText: document.getElementById('app')?.dataset.textSize,
        htmlLang: document.documentElement.lang,
        langKey: localStorage.getItem('nd.lang'),
        saveText: (() => {
          try {
            return JSON.parse(localStorage.getItem('neonDodge.save') || 'null')?.textSize;
          } catch {
            return undefined;
          }
        })(),
        pressedLarge: document.getElementById('set-text-l')?.getAttribute('aria-pressed'),
      }));
      expectPlain(
        initial.htmlText === 'l' && initial.appText === 'l' && initial.pressedLarge === 'true',
        scope,
        `text size is not at its largest value (html=${JSON.stringify(initial.htmlText)}, app=${JSON.stringify(initial.appText)}, save=${JSON.stringify(initial.saveText)}, #set-text-l aria-pressed=${JSON.stringify(initial.pressedLarge)})`,
      );
      expectPlain(
        initial.langKey === 'zh' && /^zh/i.test(initial.htmlLang),
        scope,
        `language is not Chinese (nd.lang=${JSON.stringify(initial.langKey)}, html lang=${JSON.stringify(initial.htmlLang)})`,
      );

      // Page and Settings sheet must not scroll sideways.
      const layout = await page.evaluate(() => {
        const html = document.documentElement;
        const body = document.body;
        const screen = document.getElementById('screen-settings');
        const card = document.querySelector('#screen-settings .set-card');
        const setBody = document.getElementById('set-body');
        const dims = (el) => (el ? { sw: el.scrollWidth, cw: el.clientWidth, rect: el.getBoundingClientRect().toJSON() } : null);
        window.scrollTo(9999, 0);
        const scrollXAfterAttempt = window.scrollX;
        window.scrollTo(0, 0);
        return {
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          docSW: html.scrollWidth,
          docCW: html.clientWidth,
          bodySW: body.scrollWidth,
          bodyCW: body.clientWidth,
          scrollXAfterAttempt,
          screen: dims(screen),
          card: dims(card),
          setBody: dims(setBody),
        };
      });
      expectPlain(
        layout.docSW <= layout.innerWidth + 1 && layout.bodySW <= layout.innerWidth + 1 && layout.scrollXAfterAttempt === 0,
        scope,
        `page scrolls sideways: documentElement ${layout.docSW}/${layout.docCW}, body ${layout.bodySW}/${layout.bodyCW}, innerWidth ${layout.innerWidth}, scrollX after attempt ${layout.scrollXAfterAttempt}`,
      );
      expectPlain(
        layout.screen && layout.screen.sw <= layout.screen.cw + 1 && layout.card && layout.card.sw <= layout.card.cw + 1 && layout.setBody && layout.setBody.sw <= layout.setBody.cw + 1,
        scope,
        `Settings sheet has horizontal overflow: screen=${JSON.stringify(layout.screen)}, card=${JSON.stringify(layout.card)}, body=${JSON.stringify(layout.setBody)}`,
      );

      // Group semantics for 字号.
      await checkTextSizeGroup(page, scope);

      // Check every present control: reachable, role/name/state, 44x44, hit test, clipping.
      for (const spec of CONTROL_SPECS) {
        await checkControl(page, scope, spec);
      }

      // Backup heading and labels are the real DOM labels used by the two backup controls.
      const backupGroup = await page.evaluate(() => ({
        heading: document.getElementById('set-g-backup')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        exportLabel: document.getElementById('set-export-label')?.textContent?.replace(/\s+/g, ' ').trim() || '',
        importLabel: document.getElementById('set-import-label')?.textContent?.replace(/\s+/g, ' ').trim() || '',
      }));
      expectPlain(
        backupGroup.heading === TX.backupGroup && backupGroup.exportLabel === TX.exportLabel && backupGroup.importLabel === TX.importLabel,
        scope,
        `backup group labels do not match the DOM labels: heading=${JSON.stringify(backupGroup.heading)}, export=${JSON.stringify(backupGroup.exportLabel)}, import=${JSON.stringify(backupGroup.importLabel)}`,
      );

      // 减少动态效果 (Reduce Motion): the game has no in-game Reduce Motion control. RIGBY has
      // not approved one, and the shipped Help text says Reduce Motion follows the device
      // setting. So Settings only shows the note about the device setting. Check that note
      // with the simulated device setting on, then confirm the note hides with it off.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForTimeout(250);
      const rmNoteOn = await page.evaluate(() => {
        const root = document.getElementById('screen-settings');
        const note = document.getElementById('settings-rm-note');
        if (!root || !note) return { missing: true };
        note.scrollIntoView({ block: 'center', inline: 'nearest' });
        const r = note.getBoundingClientRect();
        const cs = getComputedStyle(note);
        const round = (n) => Math.round(n * 100) / 100;
        return {
          missing: false,
          inSettings: root.contains(note),
          hidden: note.hidden,
          visible:
            !note.hidden &&
            cs.display !== 'none' &&
            cs.visibility !== 'hidden' &&
            r.width > 0 &&
            r.height > 0,
          text: String(note.textContent ?? '').replace(/\s+/g, ' ').trim(),
          rect: { left: round(r.left), top: round(r.top), right: round(r.right), bottom: round(r.bottom), width: round(r.width), height: round(r.height) },
          viewport: { width: window.innerWidth, height: window.innerHeight },
          offScreen: r.left < -0.5 || r.right > window.innerWidth + 0.5,
        };
      });
      const rmNoteText = '已开启“减少动态效果”，淡入淡出已关闭。';
      expectPlain(
        !rmNoteOn.missing && rmNoteOn.inSettings && rmNoteOn.visible && rmNoteOn.text === rmNoteText,
        scope,
        `Settings does not show the device Reduce Motion note: ${JSON.stringify(rmNoteOn)}`,
      );
      expectPlain(
        !rmNoteOn.missing && !rmNoteOn.offScreen,
        scope,
        `device Reduce Motion note is off the screen edge: ${JSON.stringify(rmNoteOn)}`,
      );
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForTimeout(250);
      const rmNoteOff = await page.evaluate(() => {
        const note = document.getElementById('settings-rm-note');
        return note ? { present: true, hidden: note.hidden } : { present: false, hidden: false };
      });
      expectPlain(
        rmNoteOff.present && rmNoteOff.hidden,
        scope,
        `device Reduce Motion note should be hidden while the device setting is off: ${JSON.stringify(rmNoteOff)}`,
      );

      // 平静模式 (Calm Play): toggle on with keyboard, check focus + save + reload; then off with click.
      const calmSpec = CONTROL_SPECS.find((s) => s.key === 'calm');
      expectPlain(
        (await page.evaluate(() => document.getElementById('set-calm-play')?.checked === false)),
        scope,
        '平静模式 (Calm Play) should start off in a fresh browser context',
      );
      await toggleCalmAndCheck(page, scope, calmSpec, true, 'keyboard');
      await toggleCalmAndCheck(page, scope, calmSpec, false, 'click');

      expectPlain(pageErrors.length === 0, scope, `page errors: ${pageErrors.join(' ; ')}`);
    } catch (err) {
      addFailure(`[${scope}] TEST CRASHED: ${err && err.stack ? err.stack : String(err)}`);
    } finally {
      await context.close();
    }
  }
} catch (err) {
  addFailure(`TEST SETUP FAILED: ${err && err.stack ? err.stack : String(err)}`);
} finally {
  await Promise.race([browser?.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 1000))]);
  server.kill('SIGKILL');
  await new Promise((resolve) => setTimeout(resolve, 200));
}

if (failures.length > 0) {
  console.error(`\nSETTINGS A11Y FAILED: ${checks} checks, ${failures.length} failed (${knownRedFailures.length} known red).\n`);
  for (const line of failures) console.error(`FAIL ${line}`);
  if (knownRedFailures.length > 0) {
    console.error(
      `\nKNOWN RED CHECK: 减少动态效果 (Reduce Motion) is missing from Settings; ${knownRedFailures.length} failing checks are marked known red. All other controls were checked.`,
    );
  }
  process.exit(1);
} else {
  console.log(`\nSETTINGS A11Y PASSED: ${checks} checks, 0 failed`);
  process.exit(0);
}
