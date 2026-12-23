import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  DUPLICATE_REFUND,
  createLootRng,
  duplicateRefundFor,
  pickLootSkin,
  resolveLootOpen,
  rollLootTier,
  type LootCatalogueEntry,
  type LootOpenResult,
  type LootResult,
  type LootTier,
} from '../src/game/loot';
import { CRATE_SECRET_IDS } from '../src/game/crates';
import { CRATE_LOOT_CATALOGUES, crateSkins } from '../src/game/skins';
import { SaveStore, SAVE_VERSION, defaultSave, sanitizeSave } from '../src/game/save';
import { t } from '../src/game/strings';
import { LootUI } from '../src/ui/loot';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const LOOT_MARKUP = HTML.match(/<section id="screen-loot"[\s\S]*?<\/section>/)?.[0] ?? '';

const SAVE_KEY = 'neonDodge.save';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const state = { blockWrite: false };
  return {
    state,
    getItem(key: string): string | null {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string): void {
      if (state.blockWrite) throw new Error('QuotaExceededError');
      data.set(key, String(value));
    },
    removeItem(key: string): void {
      data.delete(key);
    },
    dump(): Record<string, string> {
      return Object.fromEntries(data);
    },
  };
}

function seedForTier(tier: LootTier): number {
  for (let seed = 1; seed < 100_000; seed++) {
    if (rollLootTier(createLootRng(seed)) === tier) return seed;
  }
  throw new Error(`no seed for ${tier}`);
}

const ALL_TIERS_CATALOGUE: LootCatalogueEntry[] = [
  { id: 't-common', tier: 'common' },
  { id: 't-rare', tier: 'rare' },
  { id: 't-epic', tier: 'epic' },
  { id: 't-legendary', tier: 'legendary' },
  { id: 't-secret', tier: 'secret' },
];

describe('duplicate refund rules', () => {
  it('uses the live 5-bucket rarity map 5/10/20/40/50', () => {
    expect({ ...DUPLICATE_REFUND }).toEqual({ common: 5, rare: 10, epic: 20, legendary: 40, secret: 50 });
    expect(Math.max(...Object.values(DUPLICATE_REFUND))).toBe(50);
  });

  it('pays 0 for a new skin and the tier amount for an owned skin', () => {
    for (const tier of ['common', 'rare', 'epic', 'legendary', 'secret'] as LootTier[]) {
      const seed = seedForTier(tier);
      const fresh = resolveLootOpen({ balance: 100, owned: [], count: 1, seed, catalogue: ALL_TIERS_CATALOGUE });
      expect(fresh.ok).toBe(true);
      if (!fresh.ok) continue;
      expect(fresh.results[0]).toMatchObject({ tier, duplicate: false, refund: 0 });
      expect(fresh.balanceAfter).toBe(50);

      const ownedId = `t-${tier}`;
      const duplicate = resolveLootOpen({
        balance: 100,
        owned: [ownedId],
        count: 1,
        seed,
        catalogue: ALL_TIERS_CATALOGUE,
      });
      expect(duplicate.ok).toBe(true);
      if (!duplicate.ok) continue;
      expect(duplicate.results[0]).toEqual({
        skinId: ownedId,
        tier,
        duplicate: true,
        refund: DUPLICATE_REFUND[tier],
      });
      expect(duplicate.refund).toBe(DUPLICATE_REFUND[tier]);
      expect(duplicate.balanceAfter).toBe(50 + DUPLICATE_REFUND[tier]);
    }
  });

  it('keeps the same fixed-seed 10 pulls (skins and rarities) with the new refund table', () => {
    const seed = 424242;
    const catalogue = CRATE_LOOT_CATALOGUES.spaceship;
    const rng = createLootRng(seed);
    const replay = [];
    for (let i = 0; i < 10; i++) {
      const tier = rollLootTier(rng);
      const skin = pickLootSkin(tier, rng, catalogue);
      replay.push({ skinId: skin.id, tier });
    }

    const fresh = resolveLootOpen({ balance: 1000, owned: [], count: 10, seed, catalogue });
    expect(fresh.ok).toBe(true);
    if (!fresh.ok) return;
    expect(fresh.results.map(({ skinId, tier }) => ({ skinId, tier }))).toEqual(replay);

    const allOwned = crateSkins('spaceship').map((skin) => skin.id);
    const dup = resolveLootOpen({ balance: 1000, owned: allOwned, count: 10, seed, catalogue });
    expect(dup.ok).toBe(true);
    if (!dup.ok) return;
    expect(dup.results.map(({ skinId, tier }) => ({ skinId, tier }))).toEqual(replay);
    expect(dup.results.every((entry) => entry.duplicate)).toBe(true);
    const rowRefunds = dup.results.reduce((sum, entry) => sum + entry.refund, 0);
    expect(dup.refund).toBe(rowRefunds);
    expect(dup.balanceAfter).toBe(1000 - 500 + rowRefunds);
  });

  it('a duplicate Secret is still a full Secret result and pays 50 SPARKS', () => {
    const seed = seedForTier('secret');
    const result = resolveLootOpen({
      balance: 50,
      owned: ['t-secret'],
      count: 1,
      seed,
      catalogue: ALL_TIERS_CATALOGUE,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.results).toEqual([
      { skinId: 't-secret', tier: 'secret', duplicate: true, refund: 50 },
    ]);
    expect(result.balanceAfter).toBe(50);
  });

  it('pays live rarity on all 9 four-tier crates and Garden Keeper now pays 20', () => {
    const fourTier = ['garden', 'weather', 'toybox', 'school', 'camping', 'cinema', 'ninja', 'clinic', 'detective'];
    expect(duplicateRefundFor('common')).toBe(5);
    expect(duplicateRefundFor('uncommon')).toBe(10);
    expect(duplicateRefundFor('rare')).toBe(10);
    expect(duplicateRefundFor('epic')).toBe(20);
    expect(duplicateRefundFor('legendary')).toBe(40);
    expect(duplicateRefundFor('secret')).toBe(50);
    const secretSeed = seedForTier('secret');
    for (const crateId of fourTier) {
      const catalogue = CRATE_LOOT_CATALOGUES[crateId as keyof typeof CRATE_LOOT_CATALOGUES];
      const liveTier = new Map(catalogue.map((entry) => [entry.id, entry.tier]));
      const allOwned = catalogue.map((entry) => entry.id);
      const batch = resolveLootOpen({ balance: 500, owned: allOwned, count: 10, seed: 9123, catalogue });
      expect(batch.ok).toBe(true);
      if (!batch.ok) continue;
      for (const row of batch.results) {
        expect(row.duplicate).toBe(true);
        expect(row.refund).toBe(duplicateRefundFor(liveTier.get(row.skinId)!));
      }
      const sealId = CRATE_SECRET_IDS[crateId as keyof typeof CRATE_SECRET_IDS]!;
      const seal = resolveLootOpen({
        balance: 50,
        owned: [sealId],
        count: 1,
        seed: secretSeed,
        catalogue,
      });
      expect(seal.ok).toBe(true);
      if (!seal.ok) continue;
      expect(seal.results[0]).toMatchObject({ skinId: sealId, tier: 'secret', duplicate: true, refund: 20 });
      expect(seal.balanceAfter).toBe(20);
    }
    expect(CRATE_SECRET_IDS.garden).toBe('garden_gnome');
  });
});

describe('duplicate save keys and migration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function oldSave(overrides: Record<string, unknown> = {}) {
    const base = defaultSave() as unknown as Record<string, unknown>;
    delete base.dupRefundTotal;
    delete base.dupCount;
    const crateId = crateSkins('spaceship').find((skin) => skin.id !== 'ship-starhopper')!.id;
    return {
      ...base,
      v: 1,
      best: 3210,
      sparks: 640,
      sparksAt: 100,
      owned: ['ship-starhopper', crateId],
      skin: 'ship-starhopper',
      skinAt: 100,
      updatedAt: 100,
      ...overrides,
    };
  }

  it('loads an old save without the new keys as 0/0 and writes v3 without touching sparks or owned', () => {
    const storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    const raw = oldSave();
    storage.setItem(SAVE_KEY, JSON.stringify(raw));
    const store = new SaveStore();

    expect(store.current.v).toBe(SAVE_VERSION);
    expect(store.current.dupRefundTotal).toBe(0);
    expect(store.current.dupCount).toBe(0);
    expect(store.current.sparks).toBe(640);
    expect(store.current.owned).toEqual(raw.owned);

    const stored = JSON.parse(storage.getItem(SAVE_KEY)!);
    expect(stored.v).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBe(3);
    expect(stored.dupRefundTotal).toBe(0);
    expect(stored.dupCount).toBe(0);
    expect(stored.sparks).toBe(640);
    expect(stored.owned).toEqual(raw.owned);
  });

  it('sanitizes missing or non-number counters to 0 and keeps real numbers', () => {
    const raw = oldSave();
    expect(sanitizeSave(raw).dupRefundTotal).toBe(0);
    expect(sanitizeSave(raw).dupCount).toBe(0);
    const bad = sanitizeSave({ ...raw, dupRefundTotal: '15', dupCount: null });
    expect(bad.dupRefundTotal).toBe(0);
    expect(bad.dupCount).toBe(0);
    const good = sanitizeSave({ ...raw, dupRefundTotal: 25, dupCount: 3 });
    expect(good.dupRefundTotal).toBe(25);
    expect(good.dupCount).toBe(3);
  });

  it('writes refund, counters, owned and balance together and keeps them on reload', () => {
    const storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    const store = new SaveStore();
    const owned = crateSkins('spaceship').map((skin) => skin.id);
    store.mergeWrite({ sparks: 1000, sparksAt: 100, owned, skin: 'ship-starhopper' });
    const before = store.current.sparks;
    const result = store.openCrateBox('spaceship', 10, 77);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.results).toHaveLength(10);
    expect(result.results.every((entry) => entry.duplicate)).toBe(true);
    const rowRefunds = result.results.reduce((sum, entry) => sum + entry.refund, 0);
    expect(result.refund).toBe(rowRefunds);
    expect(result.refund).toBeLessThanOrEqual(500);
    const badgeSparks = result.badgeSparks ?? 0;
    expect(result.balanceAfter).toBe(before - 500 + rowRefunds + badgeSparks);
    expect(store.current.sparks).toBe(result.balanceAfter);
    expect(store.current.dupRefundTotal).toBe(rowRefunds);
    expect(store.current.dupCount).toBe(10);

    const reloaded = new SaveStore();
    expect(reloaded.current.sparks).toBe(result.balanceAfter);
    expect(reloaded.current.dupRefundTotal).toBe(rowRefunds);
    expect(reloaded.current.dupCount).toBe(10);
    expect(reloaded.current.owned).toEqual(store.current.owned);
  });

  it('rolls back the whole open when the save write fails', () => {
    const storage = memoryStorage();
    vi.stubGlobal('window', { localStorage: storage });
    const store = new SaveStore();
    const owned = crateSkins('spaceship').map((skin) => skin.id);
    store.mergeWrite({ sparks: 1000, sparksAt: 100, owned, skin: 'ship-starhopper' });
    const before = JSON.parse(JSON.stringify(store.current));
    const rawBefore = storage.dump();

    storage.state.blockWrite = true;
    const result = store.openCrateBox('spaceship', 10, 77);
    expect(result).toEqual({ ok: false, reason: 'save' });
    expect(store.current).toEqual(before);
    expect(storage.dump()).toEqual(rawBefore);
  });
});

describe('duplicate reveal UI and strings', () => {
  let ui: LootUI | null = null;
  let soundSpy: ReturnType<typeof vi.fn>;
  let hapticSpy: ReturnType<typeof vi.fn>;

  const NON_SECRET_POOL = CRATE_LOOT_CATALOGUES.spaceship.filter((entry) => entry.tier !== 'secret');

  function nonSecretResult(index = 0): LootResult {
    const entry = NON_SECRET_POOL[index % NON_SECRET_POOL.length];
    return { skinId: entry.id, tier: entry.tier as LootTier, duplicate: false, refund: 0 };
  }

  function makeResult(results: LootResult[]): LootOpenResult {
    const spent = results.length === 1 ? 50 : 500;
    const refund = results.reduce((sum, entry) => sum + entry.refund, 0);
    return {
      ok: true,
      spent,
      refund,
      balanceAfter: 100_000 - spent + refund,
      ownedAfter: results.map((entry) => entry.skinId),
      results,
    };
  }

  function viewState(reduceMotion: boolean, balance = 100_000) {
    return { balance, owned: new Set<string>(), reduceMotion, crate: 'spaceship' as const };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const noop = () => {};
      const gradient = () => ({ addColorStop: () => {} });
      const base: Record<PropertyKey, unknown> = {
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
        setTransform: noop,
        setLineDash: noop,
        getLineDash: () => [],
        measureText: (text: string) => ({ width: text.length * 8 }),
        createLinearGradient: gradient,
        createRadialGradient: gradient,
        createPattern: () => null,
        clearRect: noop,
      };
      return new Proxy(base, {
        get(target, prop) {
          if (prop in target) return target[prop];
          return noop;
        },
        set(target, prop, value) {
          target[prop] = value;
          return true;
        },
      }) as unknown as CanvasRenderingContext2D;
    } as unknown as typeof HTMLCanvasElement.prototype.getContext);
    document.body.innerHTML = LOOT_MARKUP;
    soundSpy = vi.fn();
    hapticSpy = vi.fn();
    ui = new LootUI({
      onClose: vi.fn(),
      onOpen: vi.fn(),
      onCrate: vi.fn(),
      onCollection: vi.fn(),
      onSound: soundSpy,
      onHaptic: hapticSpy,
    });
  });

  afterEach(() => {
    ui?.close();
    ui = null;
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('has the exact EN and zh strings within the length limits', () => {
    expect(t('loot.dupPill', 'en')).toBe('DUPLICATE +{n}');
    expect(t('loot.dupPill', 'zh')).toBe('重复 +{n}');
    expect(t('loot.dupSummary', 'en')).toBe('Duplicates returned {n} SPARKS.');
    expect(t('loot.dupSummary', 'zh')).toBe('重复返还 {n} 火花。');
    expect(t('loot.dupNote', 'en')).toBe('Already owned. {n} SPARKS back.');
    expect(t('loot.dupNote', 'zh')).toBe('已拥有，返还 {n} 火花。');

    const fill = (key: string, locale: 'en' | 'zh', n: number) => t(key, locale).replace('{n}', String(n));
    expect(fill('loot.dupPill', 'en', 500).length).toBeLessThanOrEqual(14);
    expect(fill('loot.dupPill', 'zh', 500).length).toBeLessThanOrEqual(8);
    expect(fill('loot.dupSummary', 'en', 500).length).toBeLessThanOrEqual(34);
    expect(fill('loot.dupSummary', 'zh', 500).length).toBeLessThanOrEqual(20);
    expect(fill('loot.dupNote', 'en', 50).length).toBeLessThanOrEqual(34);
    expect(fill('loot.dupNote', 'zh', 50).length).toBeLessThanOrEqual(20);
  });

  it('styles the pill with the exact fill, 1px rarity border, radius and 150ms fade', () => {
    expect(CSS).toMatch(/\.loot-dup-pill\s*\{[^}]*background:\s*#0C111B/i);
    expect(CSS).toMatch(/\.loot-dup-pill\s*\{[^}]*border:\s*1px solid var\(--tier-color/i);
    expect(CSS).toMatch(/\.loot-dup-pill\s*\{[^}]*border-radius:\s*8px/);
    expect(CSS).toMatch(/\.loot-dup-pill\.is-in\s*\{[^}]*animation:\s*loot-dup-pill-in 150ms/);
    expect(CSS).toMatch(/@keyframes loot-dup-pill-in\s*\{[^}]*from\s*\{\s*opacity:\s*0;[^}]*\}\s*to\s*\{\s*opacity:\s*1;/s);
  });

  it('shows the one-open note and pill only for a duplicate; a new skin stays unchanged', () => {
    const fresh = nonSecretResult(0);
    ui!.open(viewState(false));
    ui!.play(makeResult([fresh]), viewState(false, 99_950));
    vi.advanceTimersByTime(6000);
    expect(document.getElementById('loot-view-reveal')!.hidden).toBe(false);
    expect(document.getElementById('loot-reveal-note')!.textContent).toBe('NEW SKIN');
    expect(document.getElementById('loot-reveal-dup')!.hidden).toBe(true);
    expect(document.getElementById('loot-reveal-dup')!.textContent).toBe('');

    const duplicate: LootResult = { ...fresh, duplicate: true, refund: 20 };
    ui!.close();
    ui!.open(viewState(false));
    const result = makeResult([duplicate]);
    ui!.play(result, viewState(false, result.balanceAfter));
    vi.advanceTimersByTime(6000);
    expect(document.getElementById('loot-view-reveal')!.hidden).toBe(false);
    expect(document.getElementById('loot-reveal-note')!.textContent).toBe('Already owned. 20 SPARKS back.');
    const pill = document.getElementById('loot-reveal-dup')!;
    expect(pill.hidden).toBe(false);
    expect(pill.textContent).toBe('DUPLICATE +20');
    expect(pill.classList.contains('is-in')).toBe(true);
    expect(document.getElementById('loot-reveal-card')!.style.getPropertyValue('--tier-color')).toBeTruthy();
    expect(document.getElementById('loot-balance')!.textContent).toBe((99_970).toLocaleString('en-US'));

    // A duplicate Secret still uses the full Secret reveal and pays 50.
    const secretEntry = CRATE_LOOT_CATALOGUES.spaceship.find((entry) => entry.tier === 'secret')!;
    const secret: LootResult = { skinId: secretEntry.id, tier: 'secret', duplicate: true, refund: 50 };
    ui!.close();
    ui!.open(viewState(false));
    const secretOpen = makeResult([secret]);
    ui!.play(secretOpen, viewState(false, secretOpen.balanceAfter));
    // Past the 2,970 ms spin, then 1,580 ms into the single Secret reveal.
    vi.advanceTimersByTime(2970 + 1400 + 180);
    expect(document.getElementById('loot-reveal-card')!.classList.contains('is-secret')).toBe(true);
    expect(document.getElementById('loot-view-reveal')!.classList.contains('is-secret-pending')).toBe(true);
    expect(document.getElementById('loot-reveal-note')!.textContent).toBe('Already owned. 50 SPARKS back.');
    expect(document.getElementById('loot-reveal-dup')!.textContent).toBe('DUPLICATE +50');
    vi.advanceTimersByTime(6000);
    expect(document.getElementById('loot-view-reveal')!.classList.contains('is-secret-complete')).toBe(true);
    expect(document.getElementById('loot-reveal-dup')!.textContent).toBe('DUPLICATE +50');
    expect(document.getElementById('loot-view-summary')!.hidden).toBe(true);
  });

  it('OPEN 10 puts pills on the right rows and one summary line under the rows only when refund > 0', () => {
    const results: LootResult[] = Array.from({ length: 10 }, (_, index) => nonSecretResult(index));
    results[0] = { ...results[0], duplicate: true, refund: 5 };
    results[2] = { ...results[2], duplicate: true, refund: 20 };
    results[9] = { ...results[9], duplicate: true, refund: 50 };
    const withDup = makeResult(results);
    ui!.open(viewState(false));
    ui!.play(withDup, viewState(false, withDup.balanceAfter));
    vi.advanceTimersByTime(13000);
    expect(document.getElementById('loot-view-summary')!.hidden).toBe(false);
    const cards = [...document.querySelectorAll<HTMLElement>('#loot-summary-grid .loot-card')];
    expect(cards).toHaveLength(10);
    expect(cards.map((card) => card.querySelector('.loot-dup-pill')?.textContent ?? null)).toEqual([
      'DUPLICATE +5',
      null,
      'DUPLICATE +20',
      null,
      null,
      null,
      null,
      null,
      null,
      'DUPLICATE +50',
    ]);
    const summaryLine = document.getElementById('loot-summary-refund')!;
    expect(summaryLine.hidden).toBe(false);
    expect(summaryLine.textContent).toBe('Duplicates returned 75 SPARKS.');
    const grid = document.getElementById('loot-summary-grid')!;
    expect(summaryLine.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(grid.compareDocumentPosition(summaryLine) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(summaryLine.closest('.loot-summary__line')).toBeNull();

    const noDupResults: LootResult[] = Array.from({ length: 10 }, (_, index) => nonSecretResult(index));
    const noDup = makeResult(noDupResults);
    ui!.close();
    ui!.open(viewState(false));
    ui!.play(noDup, viewState(false, noDup.balanceAfter));
    vi.advanceTimersByTime(13000);
    expect(document.getElementById('loot-view-summary')!.hidden).toBe(false);
    expect(document.querySelectorAll('#loot-summary-grid .loot-dup-pill')).toHaveLength(0);
    expect(document.getElementById('loot-summary-refund')!.hidden).toBe(true);
    expect(document.getElementById('loot-summary-refund')!.textContent).toBe('');
  });

  it('uses the same reveal timing, cues, glow class and action delay for common and Secret', () => {
    const run = (result: LootResult, reduceMotion: boolean) => {
      ui!.close();
      ui!.open(viewState(reduceMotion));
      soundSpy.mockClear();
      const open = makeResult([result]);
      ui!.play(open, viewState(reduceMotion, open.balanceAfter));
      if (reduceMotion) {
        vi.advanceTimersByTime(1349);
        const before = document.getElementById('loot-reveal-actions')!.hidden;
        vi.advanceTimersByTime(1);
        return {
          revealHidden: document.getElementById('loot-view-reveal')!.hidden,
          before,
          after: document.getElementById('loot-reveal-actions')!.hidden,
          glowing: document.getElementById('loot-reveal-card')!.classList.contains('is-revealing'),
          sounds: soundSpy.mock.calls.map((call) => call[0]),
        };
      }
      vi.advanceTimersByTime(2970 + 180);
      expect(document.getElementById('loot-view-reveal')!.hidden).toBe(false);
      const before = document.getElementById('loot-reveal-actions')!.hidden;
      vi.advanceTimersByTime(5099);
      const stillPending = document.getElementById('loot-reveal-actions')!.hidden;
      vi.advanceTimersByTime(1);
      return {
        revealHidden: document.getElementById('loot-view-reveal')!.hidden,
        before,
        stillPending,
        after: document.getElementById('loot-reveal-actions')!.hidden,
        glowing: document.getElementById('loot-reveal-card')!.classList.contains('is-revealing'),
        sounds: soundSpy.mock.calls.map((call) => call[0]),
      };
    };
    const secretEntry = CRATE_LOOT_CATALOGUES.spaceship.find((entry) => entry.tier === 'secret')!;
    const common = run(nonSecretResult(0), false);
    const secret = run({ skinId: secretEntry.id, tier: 'secret', duplicate: false, refund: 0 }, false);
    expect(common).toEqual(secret);
    expect(common).toMatchObject({ revealHidden: false, before: true, stillPending: true, after: false, glowing: true });
    expect(common.sounds).toEqual(secret.sounds);
    expect(common.sounds).toContain('secret_tell');
    expect(common.sounds).toContain('secret-swell');

    const reducedCommon = run(nonSecretResult(0), true);
    const reducedSecret = run(
      { skinId: secretEntry.id, tier: 'secret', duplicate: false, refund: 0 },
      true,
    );
    expect(reducedCommon).toEqual(reducedSecret);
    expect(reducedCommon).toMatchObject({ revealHidden: false, before: true, after: false, glowing: true });
  });
});
