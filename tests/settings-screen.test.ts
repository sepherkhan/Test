import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { SaveStore, VOLUME_DEFAULT, defaultSave, sanitizeSave } from '../src/game/save';
import { t } from '../src/game/strings';
import { SettingsUI, type SettingsHandlers, type SettingsView } from '../src/ui/settings';
import { encodeSaveCode } from '../src/backupCode';
import { TERMS_URL, PRIVACY_POLICY_URL, SUPPORT_URL } from '../src/config/appLinks';
import { DEV_TOOLS_ENABLED } from '../src/config/flags';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src', 'settings.css'), 'utf8');
const SETTINGS_SOURCE = readFileSync(path.join(ROOT, 'src', 'ui', 'settings.ts'), 'utf8');
const DEV_PANEL_SOURCE = readFileSync(path.join(ROOT, 'src', 'ui', 'devPanel.ts'), 'utf8');
const GAME_SOURCE = readFileSync(path.join(ROOT, 'src', 'game', 'game.ts'), 'utf8');

function parsedSettings(): Document {
  const doc = new DOMParser().parseFromString(HTML, 'text/html');
  return doc;
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing #${id}`);
  return node as T;
}

function view(overrides: Partial<SettingsView> = {}): SettingsView {
  return {
    volSfx: 70,
    volMusic: 70,
    muted: false,
    lang: 'en',
    calmPlay: false,
    calmSofter: false,
    calmNoBg: false,
    calmSteady: false,
    systemReducedMotion: false,
    name: '',
    textSize: 'm',
    contrast: false,
    ...overrides,
  };
}

describe('settings screen: static markup and copy', () => {
  it('has the twelve groups in the required order with Display first, Appearance second, and the danger zone then Error log at the bottom', () => {
    const doc = parsedSettings();
    const screen = doc.getElementById('screen-settings')!;
    const groups = Array.from(screen.querySelectorAll<HTMLElement>('.set-group'));
    expect(groups.map((g) => g.dataset.group)).toEqual([
      'display',
      'appearance',
      'language',
      'sound',
      'controls',
      'calm',
      'names',
      'backup',
      'legal',
      'about',
      'danger',
      'errorlog',
    ]);
    expect(groups.map((g) => g.querySelector('.set-group__title')?.textContent?.trim())).toEqual([
      'Display',
      'Appearance',
      'Language',
      'Sound',
      'Controls',
      'Calm play',
      'Names and leaderboard',
      'Backup',
      'Legal',
      'About',
      'Danger zone',
      'Error log',
    ]);
    expect(screen.querySelector('#set-body')!.lastElementChild).toBe(groups[11]);
    expect(groups[10].classList.contains('set-group--danger')).toBe(true);
    expect(groups[11].dataset.group).toBe('errorlog');
    expect(CSS).toMatch(/\.set-group--danger\s*\{[^}]*margin-top:\s*48px;/);
  });

  it('has the exact EN and ZH group headers and row strings from the spec', () => {
    const expectedGroups: Array<[string, string, string]> = [
      ['set.group.display', 'Display', '显示'],
      ['set.group.appearance', 'Appearance', '外观'],
      ['set.group.lang', 'Language', '语言'],
      ['set.group.sound', 'Sound', '声音'],
      ['set.group.controls', 'Controls', '操作'],
      ['set.group.calm', 'Calm play', '平静模式'],
      ['set.group.names', 'Names and leaderboard', '昵称与排行榜'],
      ['set.group.backup', 'Backup', '备份'],
      ['set.group.legal', 'Legal', '法律与支持'],
      ['set.group.about', 'About', '关于'],
      ['set.group.danger', 'Danger zone', '危险操作'],
      ['set.group.errorLog', 'Error log', '错误记录'],
    ];
    for (const [key, en, zh] of expectedGroups) {
      expect(t(key, 'en')).toBe(en);
      expect(t(key, 'zh')).toBe(zh);
    }
    const rows: Array<[string, string, string]> = [
      ['set.lang', 'Language', '语言'],
      ['set.changeName', 'Change name', '更改昵称'],
      ['set.blocked', 'Blocked names', '已屏蔽昵称'],
      ['set.terms', 'Terms of Use', '使用条款'],
      ['set.privacy', 'Privacy Policy', '隐私政策'],
      ['set.support', 'Support', '支持'],
      ['set.version', 'Version 1.0.1 (1)', '版本 1.0.1 (1)'],
    ];
    for (const [key, en, zh] of rows) {
      expect(t(key, 'en')).toBe(en);
      expect(t(key, 'zh')).toBe(zh);
    }
    expect(t('set.export', 'en')).toBe('Export backup code');
    expect(t('set.export', 'zh')).toBe('导出备份码');
    expect(t('set.export.desc', 'en')).toBe('Copy a code that saves your progress.');
    expect(t('set.export.desc', 'zh')).toBe('复制一个保存进度的代码。');
    expect(t('set.import', 'en')).toBe('Import backup code');
    expect(t('set.import', 'zh')).toBe('导入备份码');
    expect(t('set.import.desc', 'en')).toBe('Paste a code to bring your progress back.');
    expect(t('set.import.desc', 'zh')).toBe('粘贴代码来找回进度。');
    expect(t('set.backup.note', 'en')).toBe(
      'A Home Screen app keeps its own save. A save in the browser stays in the browser.',
    );
    expect(t('set.backup.note', 'zh')).toBe('主屏幕应用有独立存档，浏览器里的存档只留在浏览器中。');
    expect(t('name.public', 'en').length).toBeGreaterThan(0);
    expect(t('calm.rm_note', 'en').length).toBeGreaterThan(0);
    expect(t('calm.rm_note', 'zh').length).toBeGreaterThan(0);
    expect(t('common.on', 'en')).toBe('On');
    expect(t('common.off', 'en')).toBe('Off');
    expect(t('common.cancel', 'zh')).toBe('取消');
  });

  it('renders the two sound sliders 0..100 default 70, the Mute button and the calm rows', () => {
    expect(t('set.soundEffects', 'en')).toBe('Sound effects');
    expect(t('set.soundEffects', 'zh')).toBe('音效');
    expect(t('set.music', 'en')).toBe('Music');
    expect(t('set.music', 'zh')).toBe('音乐');
    expect(t('set.mute', 'en')).toBe('Mute');
    expect(t('set.mute', 'zh')).toBe('静音');
    const doc = parsedSettings();
    const sound = doc.querySelector('.set-group[data-group="sound"]')!;
    const sfx = sound.querySelector<HTMLInputElement>('#set-vol-sfx')!;
    const music = sound.querySelector<HTMLInputElement>('#set-vol-music')!;
    for (const slider of [sfx, music]) {
      expect(slider).not.toBeNull();
      expect(slider.getAttribute('min')).toBe('0');
      expect(slider.getAttribute('max')).toBe('100');
      expect(slider.getAttribute('value')).toBe('70');
      expect(slider.getAttribute('type')).toBe('range');
    }
    expect(sound.querySelector('label[for="set-vol-sfx"]')?.textContent).toBe('Sound effects');
    expect(sound.querySelector('label[for="set-vol-music"]')?.textContent).toBe('Music');
    expect(sound.querySelector('#set-vol-sfx-value')?.textContent).toBe('70');
    expect(sound.querySelector('#set-vol-music-value')?.textContent).toBe('70');
    const mute = sound.querySelector<HTMLButtonElement>('#set-mute')!;
    expect(mute.tagName).toBe('BUTTON');
    expect(mute.getAttribute('aria-pressed')).toBe('false');
    expect(mute.textContent?.trim()).toBe('Mute');

    const calm = doc.querySelector('.set-group[data-group="calm"]')!;
    for (const id of ['set-calm-play', 'set-calm-softer', 'set-calm-nobg', 'set-calm-steady']) {
      expect(calm.querySelector(`#${id}`), id).not.toBeNull();
    }
    expect(calm.querySelector('#settings-rm-note')).not.toBeNull();
    expect(calm.querySelector('#settings-rm-note')?.hasAttribute('hidden')).toBe(true);
  });

  it('has the backup desc/footer, static version row, legal links and support page', () => {
    const doc = parsedSettings();
    const backup = doc.querySelector('.set-group[data-group="backup"]')!;
    expect(backup.querySelector('#set-export-label')?.textContent).toBe('Export backup code');
    expect(backup.querySelector('#set-export-label')?.parentElement?.querySelector('.set-row__desc')?.textContent).toBe(
      'Copy a code that saves your progress.',
    );
    expect(backup.querySelector('#set-import-label')?.textContent).toBe('Import backup code');
    expect(backup.querySelector('#set-import-label')?.parentElement?.querySelector('.set-row__desc')?.textContent).toBe(
      'Paste a code to bring your progress back.',
    );
    expect(backup.querySelector('.set-group__note')?.textContent).toBe(
      'A Home Screen app keeps its own save. A save in the browser stays in the browser.',
    );

    const about = doc.querySelector('.set-group[data-group="about"]')!;
    const versionRow = about.querySelector('#set-version-row')!;
    expect(versionRow.querySelector('#btn-settings-version')?.textContent).toBe('Version 1.0.1 (1)');
    expect(versionRow.querySelector('#btn-settings-version')?.tagName).toBe('SPAN');
    expect(versionRow.querySelector('button, a, .set-chevron')).toBeNull();
    expect(versionRow.getAttribute('role')).toBeNull();
    expect(versionRow.hasAttribute('tabindex')).toBe(false);

    expect(TERMS_URL).toBe('https://neon-dodge-2xp8rz.freebuff.site/terms.html');
    expect(PRIVACY_POLICY_URL).toBe('https://neon-dodge-2xp8rz.freebuff.site/privacy.html');
    expect(SUPPORT_URL).toBe('https://neon-dodge-2xp8rz.freebuff.site/support.html');
    expect(doc.querySelector('#link-terms')?.getAttribute('href')).toBe(TERMS_URL);
    expect(doc.querySelector('#link-privacy')?.getAttribute('href')).toBe(PRIVACY_POLICY_URL);
    expect(doc.querySelector('#link-support')?.getAttribute('href')).toBe(SUPPORT_URL);
    expect(doc.querySelector('#link-terms')?.textContent?.trim()).toBe('Terms of Use');
    expect(doc.querySelector('#link-privacy')?.textContent?.trim()).toBe('Privacy Policy');
    expect(doc.querySelector('#link-support')?.textContent?.trim()).toBe('Support');
    for (const file of ['terms.html', 'privacy.html', 'support.html']) {
      expect(existsSync(path.join(ROOT, 'public', file)), file).toBe(true);
    }
    expect(readFileSync(path.join(ROOT, 'public', 'support.html'), 'utf8')).toContain('What the game is');
  });

  it('has no Save button and no fixed row heights', () => {
    const doc = parsedSettings();
    const screen = doc.getElementById('screen-settings')!;
    const buttons = Array.from(screen.querySelectorAll('button'));
    expect(buttons.map((b) => b.textContent?.trim() ?? '').filter((text) => /^save\b/i.test(text))).toEqual([]);
    expect(doc.getElementById('btn-set-name-save')?.textContent?.trim()).toBe('Use name');
    const rowBlock = CSS.match(/\.set-row\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(rowBlock).not.toMatch(/(^|;)\s*height:/);
    expect(rowBlock).toMatch(/min-height:\s*56px;/);
  });

  it('keeps release version row static and gates the DEV tap on DEV_TOOLS_ENABLED', () => {
    expect(typeof DEV_TOOLS_ENABLED).toBe('boolean');
    expect(SETTINGS_SOURCE).toContain('if (DEV_TOOLS_ENABLED) {');
    const gate = SETTINGS_SOURCE.indexOf('if (DEV_TOOLS_ENABLED) {');
    const install = SETTINGS_SOURCE.indexOf('this.devPanel = installDevPanel(');
    expect(gate).toBeGreaterThan(-1);
    expect(install).toBeGreaterThan(gate);
    expect(SETTINGS_SOURCE).not.toContain('this.versionRow.addEventListener');
    expect(DEV_PANEL_SOURCE).toContain("versionRow.addEventListener('click'");
    expect(DEV_PANEL_SOURCE).toContain('if (!DEV_TOOLS_ENABLED) return');
    expect(GAME_SOURCE).toContain("this.app.dataset.lang = state.lang");
    expect(GAME_SOURCE).toContain('this.renderer.setNoMovingBackground(noBg)');
    expect(GAME_SOURCE).toContain('this.renderer.setSofterEffects(softer)');
    expect(GAME_SOURCE).toContain('this.engine.setSofterEffects(softer)');
  });
});

describe('settings screen: geometry and accessibility CSS', () => {
  it('uses 12 px side padding, 52x32 toggles with 44 px hit area, 44x44 chevrons and dividers', () => {
    expect(CSS).toMatch(/\.set-row\s*\{[^}]*padding:\s*10px 12px;/);
    expect(CSS).toMatch(/\.set-switch\s*\{[^}]*width:\s*52px;[^}]*height:\s*44px;/s);
    expect(CSS).toMatch(/\.set-switch__track\s*\{[^}]*width:\s*52px;[^}]*height:\s*32px;/s);
    expect(CSS).toMatch(/\.set-chevron\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/s);
    expect(CSS).toMatch(/\.set-row-group \+ \.set-row-group\s*\{[^}]*border-top:/);
    expect(CSS).toMatch(/\.set-group__title\s*\{/);
  });

  it('stacks controls below wrapped or large text with an 8 px gap, right aligned', () => {
    expect(CSS).toMatch(/\.set-row\s*\{[^}]*flex-wrap:\s*wrap;[^}]*gap:\s*8px 12px;/s);
    expect(CSS).toMatch(/\.set-row\.is-tall \.set-row__text\s*\{[^}]*flex-basis:\s*100%;/);
    expect(CSS).toMatch(/\.set-row\.is-tall \.set-row__control,\s*\.set-row\.is-tall \.set-row__go\s*\{[^}]*margin-left:\s*auto;/);
    expect(SETTINGS_SOURCE).toContain("const largeText = rootFont >= 24;");
    expect(SETTINGS_SOURCE).toContain("row.classList.toggle('is-tall', tall);");
    expect(SETTINGS_SOURCE).toContain('new ResizeObserver');
  });

  it('moves the slider to its own full-width line on narrow screens or at 200% text', () => {
    expect(CSS).toMatch(/@media \(max-width: 480px\)[\s\S]*\.set-row--slider \.set-row__text\s*\{[^}]*flex-basis:\s*100%;/);
    expect(CSS).toMatch(/@media \(max-width: 480px\)[\s\S]*\.set-row--slider \.set-row__control\.set-slider\s*\{[^}]*width:\s*100%;/);
    expect(CSS).toMatch(/\.set-row\.is-tall \.set-row__control\.set-slider\s*\{[^}]*width:\s*100%;/);
  });

  it('never uppercases, nowraps or clips Chinese and lets text wrap anywhere', () => {
    expect(CSS).toMatch(/#screen-settings\[data-lang='zh'\][\s\S]*text-transform:\s*none;/);
    expect(CSS).toMatch(/#screen-settings\[data-lang='zh'\][\s\S]*letter-spacing:\s*0;/);
    expect(CSS).toMatch(/\.set-row__label\s*\{[^}]*white-space:\s*normal;[^}]*overflow-wrap:\s*anywhere;/s);
    expect(CSS).toMatch(/\.set-row__desc\s*\{[^}]*white-space:\s*normal;[^}]*overflow-wrap:\s*anywhere;/s);
    expect(CSS).toMatch(/\.set-row__label\s*\{[^}]*text-transform:\s*none;/s);
    expect(CSS).not.toMatch(/text-overflow:\s*ellipsis/);
    expect(CSS).not.toMatch(/white-space:\s*nowrap/);
  });
});

describe('settings save: new saves, old saves, reload persistence and reset', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('new saves get volume 70 for both sliders, mute off, lang en, calm off, sound and music on', () => {
    expect(VOLUME_DEFAULT).toBe(70);
    expect(defaultSave()).toMatchObject({
      volume: 70,
      volSfx: 70,
      volMusic: 70,
      muted: false,
      mute: false,
      lang: 'en',
      calmPlay: false,
      calmSofter: false,
      calmNoBg: false,
      calmSteady: false,
      sound: true,
      music: true,
    });
    const save = new SaveStore();
    expect(save.current.volume).toBe(70);
    expect(save.current.volSfx).toBe(70);
    expect(save.current.volMusic).toBe(70);
    expect(save.current.muted).toBe(false);
    expect(save.current.mute).toBe(false);
    expect(save.current.lang).toBe('en');
    expect(save.current.calmPlay).toBe(false);
    expect(window.localStorage.getItem('nd.set.volSfx')).toBe('70');
    expect(window.localStorage.getItem('nd.set.volMusic')).toBe('70');
    expect(window.localStorage.getItem('nd.set.muted')).toBe('false');
    expect(save.storageIssue).toBe('none');
  });

  it('old saves keep their values and get defaults for every new key', () => {
    const old = {
      v: 1,
      best: 4321,
      sparks: 88,
      owned: ['ship-starhopper', 'animal-tabby-cat'],
      skin: 'animal-tabby-cat',
      theme: 'midnight',
      sound: false,
      volume: 85,
      ballSpeed: 120,
      controls: 'keys',
      leftHanded: true,
      shake: 'low',
      reduceMotion: true,
      haptics: false,
      onboarded: true,
    };
    window.localStorage.setItem('neonDodge.save', JSON.stringify(old));
    const save = new SaveStore();
    expect(save.current).toMatchObject({
      best: 4321,
      sparks: 88,
      volume: 85,
      volSfx: 85,
      volMusic: 85,
      muted: false,
      sound: false,
      volumeAt: 0,
      lang: 'en',
      langAt: 0,
      mute: false,
      muteAt: 0,
      calmPlay: false,
      calmPlayAt: 0,
      calmSofter: false,
      calmSofterAt: 0,
      calmNoBg: false,
      calmNoBgAt: 0,
      calmSteady: false,
      calmSteadyAt: 0,
      reduceMotion: true,
    });
    expect(sanitizeSave(old)).toMatchObject({ lang: 'en', mute: false, calmPlay: false, volume: 85, volSfx: 85, volMusic: 85, muted: false });
    expect(window.localStorage.getItem('nd.set.volSfx')).toBe('85');
    expect(window.localStorage.getItem('nd.set.volMusic')).toBe('85');
    expect(window.localStorage.getItem('nd.set.muted')).toBe('false');
  });

  it('every setting persists across reloads with timestamps', () => {
    const save = new SaveStore();
    save.setSound(false);
    save.setMusic(false);
    save.setVolume(33);
    save.setMute(true);
    save.setLang('zh');
    save.setCalmPlay(true);
    save.setCalmSofter(true);
    save.setCalmNoBg(true);
    save.setCalmSteady(true);
    expect(save.current.volumeAt).toBeGreaterThan(0);
    expect(save.current.langAt).toBeGreaterThan(0);
    expect(save.current.muteAt).toBeGreaterThan(0);
    expect(save.current.calmPlayAt).toBeGreaterThan(0);
    expect(save.current.calmSteadyAt).toBeGreaterThan(0);

    const reloaded = new SaveStore().current;
    expect(reloaded).toMatchObject({
      sound: false,
      music: false,
      volume: 33,
      volSfx: 33,
      volMusic: 33,
      mute: true,
      muted: true,
      lang: 'zh',
      calmPlay: true,
      calmSofter: true,
      calmNoBg: true,
      calmSteady: true,
    });
    expect(sanitizeSave({ volume: 999 }).volume).toBe(100);
    expect(sanitizeSave({ volume: -5 }).volume).toBe(0);
    expect(sanitizeSave({ volSfx: 999 }).volSfx).toBe(100);
    expect(sanitizeSave({ volMusic: -5 }).volMusic).toBe(0);
    expect(sanitizeSave({ lang: 'fr' }).lang).toBe('en');
  });

  it('reset progress keeps every setting, SPARKS and owned skins', () => {
    const save = new SaveStore();
    save.mergeWrite({
      best: 900,
      sparks: 500,
      owned: ['ship-starhopper', 'animal-tabby-cat', 'alien-xeno-queen'],
    });
    save.setVolume(44);
    save.setMute(true);
    save.setLang('zh');
    save.setCalmPlay(true);
    save.setCalmSofter(true);
    save.setCalmNoBg(true);
    save.setCalmSteady(true);
    save.setSound(false);

    const reset = save.resetProgress(false);
    expect(reset.best).toBe(0);
    expect(reset.sparks).toBeGreaterThanOrEqual(500);
    expect(reset.owned).toEqual(expect.arrayContaining(['ship-starhopper', 'animal-tabby-cat', 'alien-xeno-queen']));
    expect(reset).toMatchObject({
      volume: 44,
      volSfx: 44,
      volMusic: 44,
      mute: true,
      muted: true,
      lang: 'zh',
      calmPlay: true,
      calmSofter: true,
      calmNoBg: true,
      calmSteady: true,
      sound: false,
    });
    const reloaded = new SaveStore().current;
    expect(reloaded).toMatchObject({ volume: 44, volSfx: 44, volMusic: 44, mute: true, muted: true, lang: 'zh', calmPlay: true, calmSteady: true, sound: false });
    expect(reloaded.owned).toEqual(expect.arrayContaining(['animal-tabby-cat', 'alien-xeno-queen']));
  });
});

describe('settings screen: interactive behaviour', () => {
  let ui: SettingsUI | null = null;
  let viewState: SettingsView;
  let handlers: SettingsHandlers & Record<string, ReturnType<typeof vi.fn>>;
  let scrollSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.localStorage.clear();
    document.body.innerHTML = '';
    const doc = parsedSettings();
    document.body.innerHTML = doc.getElementById('screen-settings')!.outerHTML;
    scrollSpy = vi.fn();
    HTMLElement.prototype.scrollIntoView = scrollSpy as unknown as typeof HTMLElement.prototype.scrollIntoView;
    viewState = view();
    const make = () => vi.fn();
    handlers = {
      onBack: make(),
      onVolSfx: make(),
      onVolMusic: make(),
      onMute: make(),
      onLang: vi.fn((lang: 'en' | 'zh') => {
        viewState = { ...viewState, lang };
        ui?.setView(viewState);
      }),
      onCalmPlay: make(),
      onCalmSofter: make(),
      onCalmNoBg: make(),
      onCalmSteady: make(),
      onTextSize: make(),
      onContrast: make(),
      onName: vi.fn((raw: string) => (raw.trim() === '' ? 'empty' : '')),
      onReset: make(),
      onDataChanged: make(),
      onBackupDone: make(),
      onBackupRestored: make(),
    } as SettingsHandlers & Record<string, ReturnType<typeof vi.fn>>;
    ui = new SettingsUI(handlers);
    ui.open(viewState);
  });

  afterEach(() => {
    ui?.destroy();
    ui = null;
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it('saves every change at once without a Save action', () => {
    const sfx = el<HTMLInputElement>('set-vol-sfx');
    sfx.value = '35';
    sfx.dispatchEvent(new Event('input', { bubbles: true }));
    expect(handlers.onVolSfx).toHaveBeenCalledWith(35);
    expect(el('set-vol-sfx-value').textContent).toBe('35');
    sfx.dispatchEvent(new Event('change', { bubbles: true }));
    expect(handlers.onVolSfx).toHaveBeenCalledTimes(1);

    const music = el<HTMLInputElement>('set-vol-music');
    music.value = '80';
    music.dispatchEvent(new Event('change', { bubbles: true }));
    expect(handlers.onVolMusic).toHaveBeenCalledWith(80);
    expect(el('set-vol-music-value').textContent).toBe('80');

    const mute = el<HTMLButtonElement>('set-mute');
    mute.click();
    expect(handlers.onMute).toHaveBeenCalledWith(true);
    expect(mute.getAttribute('aria-pressed')).toBe('true');
    // Mute keeps both slider values and their outputs.
    expect(sfx.value).toBe('35');
    expect(music.value).toBe('80');
    expect(el('set-vol-sfx-value').textContent).toBe('35');
    expect(el('set-vol-music-value').textContent).toBe('80');

    el<HTMLInputElement>('set-calm-play').click();
    expect(handlers.onCalmPlay).toHaveBeenCalledWith(true);
    el<HTMLInputElement>('set-calm-softer').click();
    expect(handlers.onCalmSofter).toHaveBeenCalledWith(true);
    el<HTMLInputElement>('set-calm-nobg').click();
    expect(handlers.onCalmNoBg).toHaveBeenCalledWith(true);
    el<HTMLInputElement>('set-calm-steady').click();
    expect(handlers.onCalmSteady).toHaveBeenCalledWith(true);
  });

  it('keeps both sliders editable when audio is dead and shows the muted button state', () => {
    ui!.setView(view({ volSfx: 40, volMusic: 90, muted: true, audioDead: true }));
    const sfx = el<HTMLInputElement>('set-vol-sfx');
    const music = el<HTMLInputElement>('set-vol-music');
    const mute = el<HTMLButtonElement>('set-mute');
    expect(sfx.value).toBe('40');
    expect(music.value).toBe('90');
    expect(el('set-vol-sfx-value').textContent).toBe('40');
    expect(el('set-vol-music-value').textContent).toBe('90');
    expect(mute.getAttribute('aria-pressed')).toBe('true');
    expect(sfx.disabled).toBe(false);
    expect(music.disabled).toBe(false);
    expect(el('screen-settings').dataset.audioDead).toBe('true');

    mute.click();
    expect(handlers.onMute).toHaveBeenCalledWith(false);
    expect(mute.getAttribute('aria-pressed')).toBe('false');
  });

  it('localizes the page in English and Chinese and switches language through the handler', () => {
    el('set-lang-btn').click();
    expect(el('set-lang-panel').hidden).toBe(false);
    el('set-lang-zh').click();
    expect(handlers.onLang).toHaveBeenCalledWith('zh');
    expect(el('screen-settings').dataset.lang).toBe('zh');
    expect(el('screen-settings').lang).toBe('zh-CN');
    expect(document.querySelector('.set-title')?.textContent).toBe('设置');
    expect(el('btn-settings-version').textContent).toBe('版本 1.0.1 (1)');
    expect(el('set-lang-value').textContent).toBe('简体中文');
    expect(el('link-terms').textContent?.trim()).toBe('使用条款');
    expect(el('link-privacy').textContent?.trim()).toBe('隐私政策');
    expect(el('link-support').textContent?.trim()).toBe('支持');
    expect(el('set-lang-panel').hidden).toBe(true);

    el('set-lang-btn').click();
    el('set-lang-en').click();
    expect(handlers.onLang).toHaveBeenCalledWith('en');
    expect(el('screen-settings').dataset.lang).toBe('en');
    expect(el('btn-settings-version').textContent).toBe('Version 1.0.1 (1)');
  });

  it('re-arms Settings status lines only while the screen is shown', () => {
    const screen = el('screen-settings');
    const importStatus = el('set-import-status');
    const exportStatus = el('set-export-status');
    screen.classList.remove('show');
    for (const status of [importStatus, exportStatus]) {
      status.setAttribute('aria-live', 'off');
      status.removeAttribute('role');
    }
    ui!.setView(viewState);
    expect(importStatus.getAttribute('aria-live')).toBe('off');
    expect(importStatus.hasAttribute('role')).toBe(false);
    expect(exportStatus.hasAttribute('role')).toBe(false);

    screen.classList.add('show');
    ui!.setView(viewState);
    expect(importStatus.getAttribute('role')).toBe('status');
    expect(importStatus.getAttribute('aria-live')).toBe('polite');
    expect(exportStatus.getAttribute('role')).toBe('status');
  });

  it('shows the Reduce Motion note only while the OS setting is on', () => {
    expect(el('settings-rm-note').hidden).toBe(true);
    ui!.setView(view({ systemReducedMotion: true }));
    expect(el('settings-rm-note').hidden).toBe(false);
    expect(el('settings-rm-note').textContent).toBe(t('calm.rm_note', 'en'));
    ui!.setView(view({ systemReducedMotion: false }));
    expect(el('settings-rm-note').hidden).toBe(true);
  });

  it('edits the name with validation and shows name.public', () => {
    el('set-name-btn').click();
    expect(el('set-name-panel').hidden).toBe(false);
    expect(el('set-name-public').textContent).toBe('Shown on the leaderboard and Quick Match.');
    const input = el<HTMLInputElement>('set-name-input');
    input.value = '';
    el('btn-set-name-save').click();
    expect(el('set-name-error').hidden).toBe(false);
    expect(el('set-name-error').textContent).toBe('Type a name first.');
    input.value = 'Tester_1';
    el('btn-set-name-save').click();
    expect(handlers.onName).toHaveBeenLastCalledWith('Tester_1');
    expect(el('set-name-value').textContent).toBe('Tester_1');
    expect(el('set-name-panel').hidden).toBe(true);
    expect(el('set-name-error').hidden).toBe(true);
  });

  it('shows the blocked names count and unblocks names from the list', () => {
    window.localStorage.setItem('neonDodge.blockedNames', JSON.stringify(['troll', 'badguy']));
    ui!.setView(viewState);
    expect(el('set-blocked-value').textContent).toBe('2');
    el('set-blocked-btn').click();
    expect(el('set-blocked-panel').hidden).toBe(false);
    const items = document.querySelectorAll('#set-blocked-list .set-blocked__item');
    expect(items).toHaveLength(2);
    (items[0].querySelector('.set-blocked__btn') as HTMLButtonElement).click();
    expect(el('set-blocked-value').textContent).toBe('1');
    expect(window.localStorage.getItem('neonDodge.blockedNames')).toBe('["badguy"]');
  });

  it('exports and imports backup codes offline, with no network calls', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', fetchSpy);
    const save = new SaveStore();
    save.mergeWrite({ best: 123, sparks: 456, owned: ['ship-starhopper', 'animal-tabby-cat'] });
    viewState = view({ volSfx: save.current.volSfx, volMusic: save.current.volMusic, muted: save.current.muted });
    ui!.setView(viewState);

    el('set-export-btn').click();
    expect(el('set-export-panel').hidden).toBe(false);
    const code = el<HTMLTextAreaElement>('set-export-code').value;
    expect(code.startsWith('ND1.')).toBe(true);
    expect(code.length).toBeLessThan(1600);
    expect(el('set-export-status').textContent).toBe('Backup code ready. Copy it and keep it safe.');
    expect(code).toBe(encodeSaveCode());

    el('btn-set-export-close').click();
    el('set-import-btn').click();
    expect(el('set-import-panel').hidden).toBe(false);
    el('btn-set-import').click();
    expect(el('set-import-status').textContent).toBe('Enter a backup code first.');
    expect(el('set-import-status').dataset.state).toBe('error');

    const input = el<HTMLTextAreaElement>('set-import-code');
    input.value = code;
    const beforeImportRaw = window.localStorage.getItem('neonDodge.save');
    el('btn-set-import').click();
    // PASS J item 8: valid code opens the preview sheet without writing anything yet.
    expect(el('backup-preview').hidden).toBe(false);
    expect(el('backup-preview-title').textContent).toBe('Check this backup');
    expect(el('backup-preview-sparks-value').textContent).toBe('456');
    expect(el('backup-preview-version-value').textContent).toBe('3');
    expect(el('btn-backup-preview-replace').textContent).toBe('Replace save');
    expect(el('btn-backup-preview-cancel').textContent).toBe('Cancel');
    expect(document.activeElement?.id).toBe('backup-preview-title');
    expect(window.localStorage.getItem('neonDodge.save')).toBe(beforeImportRaw);
    expect(handlers.onBackupRestored).not.toHaveBeenCalled();
    expect(input.value).toBe(code);

    el('btn-backup-preview-replace').click();
    expect(el('backup-preview').hidden).toBe(true);
    expect(el('set-backup-loaded').textContent).toBe('Backup loaded. Your progress is now from this backup.');
    expect(el('set-backup-loaded').hidden).toBe(false);
    expect(handlers.onBackupRestored).toHaveBeenCalledTimes(1);
    expect(handlers.onDataChanged).not.toHaveBeenCalled();
    expect(input.value).toBe('');
    expect(document.activeElement?.id).toBe('btn-set-import');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('requires both reset steps: step 1 changes nothing and only step 2 confirms', () => {
    el('btn-reset-progress').click();
    expect(el('reset-step-1').hidden).toBe(false);
    expect(el('reset-step-2').hidden).toBe(true);
    expect(el('set-reset-row').hidden).toBe(true);
    expect(handlers.onReset).not.toHaveBeenCalled();
    const step1 = el('reset-step-1').textContent ?? '';
    for (const phrase of ['Deleted', 'Kept', 'SPARKS', 'Earned skins', 'Backup code', 'All settings']) {
      expect(step1).toContain(phrase);
    }

    el('btn-reset-cancel-1').click();
    expect(el('reset-step-1').hidden).toBe(true);
    expect(el('set-reset-row').hidden).toBe(false);
    expect(handlers.onReset).not.toHaveBeenCalled();

    el('btn-reset-progress').click();
    el('btn-reset-continue').click();
    expect(el('reset-step-1').hidden).toBe(true);
    expect(el('reset-step-2').hidden).toBe(false);
    expect(handlers.onReset).not.toHaveBeenCalled();
    const step2 = el('reset-step-2').textContent ?? '';
    expect(step2).toContain('Confirm reset progress?');
    expect(step2).toContain('SPARKS');
    expect(step2).toContain('Earned skins');
    expect(step2).toContain('Backup code');

    el('btn-reset-cancel-2').click();
    expect(el('reset-step-2').hidden).toBe(true);
    expect(handlers.onReset).not.toHaveBeenCalled();

    el('btn-reset-progress').click();
    el('btn-reset-continue').click();
    el('btn-reset-confirm').click();
    expect(handlers.onReset).toHaveBeenCalledTimes(1);
    expect(handlers.onReset).toHaveBeenCalledWith(false);
    expect(handlers.onReset).not.toHaveBeenCalledWith(true);

    ui!.showResetDone(false);
    expect(el('settings-status').textContent).toBe('Progress reset. SPARKS, skins, backup code and settings were kept.');
    expect(el('set-reset-row').hidden).toBe(false);
    expect(el('reset-step-2').hidden).toBe(true);
  });

  it('opens the hidden DEV panel only after seven version taps and closes it again', () => {
    expect(el('dev-panel').hidden).toBe(true);
    const versionRow = el('set-version-row');
    for (let i = 0; i < 6; i++) versionRow.click();
    expect(el('dev-panel').hidden).toBe(true);
    versionRow.click();
    expect(el('dev-panel').hidden).toBe(false);
    el('btn-dev-close').click();
    expect(el('dev-panel').hidden).toBe(true);
  });
});
