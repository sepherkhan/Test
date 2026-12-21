import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { CRATES, getCrate } from '../src/game/crates';
import { ALL_SKINS, crateSkins, STARTER_SKIN_ID } from '../src/game/skins';
import { STRINGS, t } from '../src/game/strings';
import {
  CRATE_MILESTONE_COUNT,
  CRATE_MILESTONE_MAX_SPARKS,
  CRATE_MILESTONE_SKINS,
  CRATE_MILESTONE_SPARKS,
  CRATE_PAID_STORAGE_KEY,
  claimCrateMilestone,
  loadCrateMilestones,
  milestonesCompletedCount,
  readCratePaid,
  writeCratePaid,
} from '../src/game/crateMilestones';
import { CollectionUI, type CollectionUIHandlers, type CollectionViewState } from '../src/ui/collection';

const ROOT = path.resolve(__dirname, '..');
const HTML = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const CSS = readFileSync(path.join(ROOT, 'src/style.css'), 'utf8');
const SECTION = HTML.slice(HTML.indexOf('<!-- SKIN COLLECTION -->'), HTML.indexOf('<!-- Leaderboard -->'));
const CSS_BLOCK = CSS.slice(
  CSS.indexOf('SKIN COLLECTION SCREEN (feature/collection-screen)'),
  CSS.indexOf('DAILY HUB (feature/daily-hub)'),
);

let ui: CollectionUI | null = null;
let handlers: CollectionUIHandlers;

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
}

function fullCrate(crateId: (typeof CRATES)[number]['id']): Set<string> {
  return new Set(crateSkins(crateId).map((skin) => skin.id));
}

function state(overrides: Partial<CollectionViewState> = {}): CollectionViewState {
  return {
    owned: new Set([STARTER_SKIN_ID]),
    selected: STARTER_SKIN_ID,
    reduceMotion: false,
    calmPlay: false,
    locale: 'en',
    ...overrides,
  };
}

function mount(): CollectionUI {
  handlers = {
    onClose: vi.fn(),
    onEquip: vi.fn(),
    onClaimCrate: vi.fn(),
    onSound: vi.fn(),
  };
  ui = new CollectionUI(handlers);
  return ui;
}

function crateTile(crateId: string): HTMLElement {
  const found = el('collection-crate-tiles').querySelector<HTMLElement>(`.col-crate-tile[data-crate="${crateId}"]`);
  if (!found) throw new Error(`missing crate tile ${crateId}`);
  return found;
}

function claimButton(crateId: string): HTMLButtonElement {
  const found = crateTile(crateId).querySelector<HTMLButtonElement>('.col-crate-claim');
  if (!found) throw new Error(`missing claim chip ${crateId}`);
  return found;
}

beforeEach(() => {
  window.localStorage.clear();
  document.body.innerHTML = SECTION;
});

afterEach(() => {
  ui?.close();
  ui = null;
  document.body.innerHTML = '';
  window.localStorage.clear();
});

describe('crate milestones UI: tiles, header and one-time claim', () => {
  it('shows 41 crate tiles with x/10 progress and no chip until a crate is full', () => {
    mount().open(state());
    const tiles = Array.from(el('collection-crate-tiles').querySelectorAll<HTMLElement>('.col-crate-tile'));
    expect(tiles).toHaveLength(CRATE_MILESTONE_COUNT);
    expect(CRATES).toHaveLength(41);
    expect(CRATE_MILESTONE_MAX_SPARKS).toBe(1640);
    expect(CRATE_MILESTONE_SKINS).toBe(10);
    expect(CRATE_MILESTONE_SPARKS).toBe(40);
    expect(el('collection-milestones').textContent).toBe('Milestones 0/41');
    for (const crate of CRATES) {
      expect(claimButton(crate.id).hidden, crate.id).toBe(true);
      expect(crateTile(crate.id).querySelector('.col-crate-tile__progress')?.textContent).toMatch(/^\d+\/10$/);
    }
    expect(claimButton('animal').hidden).toBe(true);
    expect(handlers.onClaimCrate).not.toHaveBeenCalled();
  });

  it('a full crate shows CLAIM 40, never auto-claims, pays once, then shows Claimed and ignores taps', () => {
    const owned = fullCrate('animal');
    mount().open(state({ owned }));
    expect(el('collection-milestones').textContent).toBe('Milestones 1/41');
    expect(crateTile('animal').querySelector('.col-crate-tile__progress')?.textContent).toBe('10/10');
    const button = claimButton('animal');
    expect(button.hidden).toBe(false);
    expect(button.textContent).toBe('CLAIM 40');
    expect(button.disabled).toBe(false);
    expect(handlers.onClaimCrate).not.toHaveBeenCalled();

    button.click();
    expect(handlers.onClaimCrate).toHaveBeenCalledTimes(1);
    expect(handlers.onClaimCrate).toHaveBeenCalledWith('animal');

    // Game writes nd.st.cratePaid, grants 40 SPARKS once and refreshes Collection.
    const first = claimCrateMilestone('animal', owned, new Set());
    expect(first.paid).toBe(40);
    writeCratePaid(first.paidSet);
    ui!.update(state({ owned, cratePaid: first.paidSet }));
    expect(button.hidden).toBe(false);
    expect(button.textContent).toBe('Claimed');
    expect(button.disabled).toBe(false);
    expect(el('collection-milestones').textContent).toBe('Milestones 1/41');
    button.click();
    expect(handlers.onClaimCrate).toHaveBeenCalledTimes(1);
    expect(claimCrateMilestone('animal', owned, readCratePaid()).paid).toBe(0);

    // Reload: Claimed comes from nd.st.cratePaid, not transient state.
    ui!.close();
    ui!.open(state({ owned, cratePaid: undefined }));
    expect(claimButton('animal').textContent).toBe('Claimed');
    expect(claimButton('animal').disabled).toBe(false);
    expect(el('collection-milestones').textContent).toBe('Milestones 1/41');
    expect(handlers.onClaimCrate).toHaveBeenCalledTimes(1);
  });

  it('uses exact EN / zh strings for the header, progress, claim and claimed states', () => {
    expect(STRINGS.en['col.milestones']).toBe('Milestones {n}/41');
    expect(STRINGS.zh['col.milestones']).toBe('里程碑 {n}/41');
    expect(STRINGS.en['col.claim']).toBe('CLAIM 40');
    expect(STRINGS.zh['col.claim']).toBe('领取 40');
    expect(STRINGS.en['col.claimed']).toBe('Claimed');
    expect(STRINGS.zh['col.claimed']).toBe('已领取');

    const owned = fullCrate('animal');
    mount().open(state({ owned, locale: 'zh' }));
    expect(el('collection-milestones').textContent).toBe('里程碑 1/41');
    expect(crateTile('animal').querySelector('.col-crate-tile__name')?.textContent).toBe(t('crate.animal.name', 'zh'));
    expect(crateTile('animal').querySelector('.col-crate-tile__progress')?.textContent).toBe('10/10');
    expect(claimButton('animal').hidden).toBe(false);
    expect(claimButton('animal').textContent).toBe('领取 40');
    ui!.update(state({ owned, locale: 'zh', cratePaid: new Set(['animal']) }));
    expect(claimButton('animal').textContent).toBe('已领取');
    expect(claimButton('animal').disabled).toBe(false);
    expect(el('collection-milestones').textContent).toBe('里程碑 1/41');

    ui!.close();
    ui!.open(state({ owned: new Set(), locale: 'zh' }));
    expect(el('collection-milestones').textContent).toBe('里程碑 0/41');
    expect(claimButton('animal').hidden).toBe(true);
  });

  it('all 41 full crates show 41/41 and every tile can pay 40 once (max 1,640)', () => {
    const owned = new Set(ALL_SKINS.map((skin) => skin.id));
    expect(milestonesCompletedCount(owned)).toBe(41);
    mount().open(state({ owned }));
    expect(el('collection-milestones').textContent).toBe('Milestones 41/41');
    let paid = new Set<import('../src/game/crates').CrateId>();
    let total = 0;
    for (const crate of CRATES) {
      expect(crateTile(crate.id).querySelector('.col-crate-tile__progress')?.textContent).toBe('10/10');
      expect(claimButton(crate.id).hidden, crate.id).toBe(false);
      expect(claimButton(crate.id).textContent).toBe('CLAIM 40');
      const claim = claimCrateMilestone(crate.id, owned, paid);
      expect(claim.ok, crate.id).toBe(true);
      expect(claim.paid).toBe(40);
      total += claim.paid;
      paid = claim.paidSet;
    }
    expect(total).toBe(1640);
    ui!.update(state({ owned, cratePaid: paid }));
    for (const crate of CRATES) {
      expect(claimButton(crate.id).textContent).toBe('Claimed');
      expect(claimButton(crate.id).disabled).toBe(false);
    }
    expect(el('collection-milestones').textContent).toBe('Milestones 41/41');
  });

  it('old save with a full crate loads as paid +0, shows Claimed, and a later full crate stays claimable', () => {
    const oldOwned = fullCrate('car');
    window.localStorage.removeItem(CRATE_PAID_STORAGE_KEY);
    const paid = loadCrateMilestones(oldOwned);
    expect(paid.has('car')).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(CRATE_PAID_STORAGE_KEY)!)).toEqual(['car']);
    expect(claimCrateMilestone('car', oldOwned, paid).paid).toBe(0);

    mount().open(state({ owned: oldOwned, cratePaid: paid }));
    expect(el('collection-milestones').textContent).toBe('Milestones 1/41');
    expect(claimButton('car').hidden).toBe(false);
    expect(claimButton('car').textContent).toBe('Claimed');
    expect(claimButton('car').disabled).toBe(false);
    claimButton('car').click();
    expect(handlers.onClaimCrate).not.toHaveBeenCalled();

    // A different crate completed after load has no paid marker: CLAIM 40 stays visible.
    const laterOwned = new Set([...oldOwned, ...fullCrate('food')]);
    ui!.update(state({ owned: laterOwned, cratePaid: paid }));
    expect(el('collection-milestones').textContent).toBe('Milestones 2/41');
    expect(claimButton('food').hidden).toBe(false);
    expect(claimButton('food').textContent).toBe('CLAIM 40');
    expect(claimButton('food').disabled).toBe(false);
    claimButton('food').click();
    expect(handlers.onClaimCrate).toHaveBeenCalledWith('food');
  });
});

describe('crate milestones layout and calm rules', () => {
  it('is 2 tiles per row at 343 px, 4 at 1024 px, with a 48 px full-tile claim chip and no motion or red', () => {
    expect(HTML).toContain('id="collection-milestones"');
    expect(HTML).toContain('id="collection-crate-tiles"');
    expect(CSS_BLOCK).toContain('grid-template-columns: repeat(2, minmax(0, 1fr));');
    expect(CSS_BLOCK).toContain('grid-template-columns: repeat(4, minmax(0, 1fr));');
    const tileRules = CSS_BLOCK.slice(CSS_BLOCK.indexOf('.col-crate-tiles {'), CSS_BLOCK.indexOf('.col-grid-wrap {'));
    expect(tileRules).toContain('width: 100%;');
    expect(tileRules).toContain('height: 48px;');
    expect(tileRules).toContain('min-height: 48px;');
    expect(tileRules).toContain('transition: none;');
    expect(tileRules).toContain('.col-screen.is-calm-play .col-crate-tile');
    expect(tileRules).toContain('.col-screen.is-reduce-motion .col-crate-claim');
    expect(tileRules).toContain('animation: none !important;');
    expect(tileRules).not.toMatch(/@keyframes|pulse|confetti|infinite/);
    // No red in the milestone tile/chip colours (teal, green and gold accents only).
    expect(tileRules.toLowerCase()).not.toMatch(/(color|background|border[^:;]*)\s*:\s*(red|#f00|#ff0000|#fb7185|#ff5cf4|#ff3ea5)/);
    expect(tileRules).toContain('#35F2FF');
    expect(tileRules).toContain('#38E07B');
    expect(tileRules).toContain('#143326');
    // Long crate names wrap to a second line inside the tile instead of clipping.
    const nameRules = tileRules.slice(tileRules.indexOf('.col-crate-tile__name {'), tileRules.indexOf('.col-crate-tile__progress {'));
    expect(nameRules).toContain('white-space: normal;');
    expect(nameRules).toContain('overflow-wrap: break-word;');
    expect(nameRules).not.toContain('white-space: nowrap;');
    expect(nameRules).not.toContain('text-overflow: ellipsis;');
    expect(getCrate('animal').name).toBe('ANIMAL');
  });

  it('Calm Play / Reduce Motion keep the same claim outcome with no sound and static tiles', () => {
    window.localStorage.setItem('nd.calmPlay', 'true');
    const owned = fullCrate('animal');
    mount().open(state({ owned, reduceMotion: true, calmPlay: true }));
    const screen = el('screen-collection');
    expect(screen.classList.contains('is-reduce-motion')).toBe(true);
    expect(screen.classList.contains('is-calm-play')).toBe(true);
    expect(claimButton('animal').textContent).toBe('CLAIM 40');
    claimButton('animal').click();
    expect(handlers.onClaimCrate).toHaveBeenCalledWith('animal');
    expect(handlers.onSound).not.toHaveBeenCalled();
    ui!.update(state({ owned, reduceMotion: true, calmPlay: true, cratePaid: new Set(['animal']) }));
    expect(claimButton('animal').textContent).toBe('Claimed');
    expect(claimButton('animal').disabled).toBe(false);
    expect(handlers.onClaimCrate).toHaveBeenCalledTimes(1);
    claimButton('animal').click();
    expect(handlers.onClaimCrate).toHaveBeenCalledTimes(1);
  });
});
