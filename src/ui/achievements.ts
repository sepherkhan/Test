/** Achievements screen: all 16 listed with a header counter, rules, dates and spark values. */

import { ACHIEVEMENTS, type AchievementDef } from '../game/achievements';
import type { CampaignState } from '../game/campaignSave';

const STAR_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.7l-5.8 3 1.1-6.5L2.6 9.6l6.5-.9L12 2.8Z"/><path d="m9.2 12.2 2 2 3.6-3.8"/></svg>';
const LOCK_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.4" width="14" height="10" rx="2.4"/><path d="M8.2 10.4V8a3.8 3.8 0 0 1 7.6 0v2.4"/><circle cx="12" cy="15.4" r="1.2"/></svg>';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`NEON DODGE: missing element #${id}`);
  return el as T;
}

function item(def: AchievementDef, record: { at: number; date: string } | undefined): HTMLLIElement {
  const unlocked = Boolean(record);
  const li = document.createElement('li');
  li.className = `ach-item ${unlocked ? 'is-unlocked' : 'is-locked'}`;
  li.dataset.ach = def.id;
  li.dataset.unlocked = String(unlocked);

  const badge = document.createElement('span');
  badge.className = 'ach-item__badge';
  badge.setAttribute('aria-hidden', 'true');
  badge.innerHTML = unlocked ? STAR_SVG : LOCK_SVG;

  const body = document.createElement('div');
  body.className = 'ach-item__body';

  const top = document.createElement('div');
  top.className = 'ach-item__top';
  const name = document.createElement('b');
  name.className = 'ach-item__name';
  name.textContent = def.name;
  const shards = document.createElement('span');
  shards.className = 'ach-item__shards';
  shards.textContent = `+${def.shards} SPARKS`;
  top.append(name, shards);

  const rule = document.createElement('p');
  rule.className = 'ach-item__rule';
  rule.textContent = def.rule;

  const meta = document.createElement('p');
  meta.className = 'ach-item__meta';
  if (unlocked && record) {
    meta.textContent = `UNLOCKED ${record.date} · +${def.shards} SPARKS`;
  } else {
    meta.textContent = `LOCKED · ${def.rule} · +${def.shards} SPARKS`;
  }

  body.append(top, rule, meta);
  li.append(badge, body);
  return li;
}

export class AchievementsUI {
  private readonly abort = new AbortController();
  private readonly count: HTMLElement;
  private readonly grid: HTMLElement;

  constructor(onBack: () => void) {
    this.count = byId('achievements-count');
    this.grid = byId('achievements-grid');
    for (const id of ['btn-achievements-back', 'btn-achievements-close']) {
      const btn = byId<HTMLButtonElement>(id);
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          btn.blur();
          onBack();
        },
        { signal: this.abort.signal },
      );
    }
  }

  destroy(): void {
    this.abort.abort();
  }

  /** Render all 16 slots from the current campaign save. */
  render(state: CampaignState): void {
    const frag = document.createDocumentFragment();
    let unlocked = 0;
    for (const def of ACHIEVEMENTS) {
      const record = state.achievements[def.id];
      if (record) unlocked++;
      frag.appendChild(item(def, record));
    }
    this.grid.replaceChildren(frag);
    this.count.textContent = `${unlocked}/${ACHIEVEMENTS.length}`;
  }
}
