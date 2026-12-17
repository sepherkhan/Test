/**
 * DOM for the 7-day login track: the Daily Hub first card and the small Home card.
 * Both entries use the same view and the same strings. No red hues, no countdown.
 */

import { LOGIN_TRACK_KEYS, type LoginTrackTile, type LoginTrackView } from '../game/loginTrack';
import { t } from '../game/strings';

function fill(template: string, n: number): string {
  return template.replace('{n}', String(n));
}

function pairTag(tag: 'span' | 'p' | 'div' | 'h3', className: string, en: string, zh: string): HTMLElement {
  const el = document.createElement(tag);
  if (className) el.className = className;
  const enEl = document.createElement('span');
  enEl.className = `${className}__en login-track__en i18n-en`.trim();
  enEl.textContent = en;
  const zhEl = document.createElement('span');
  zhEl.className = `${className}__zh`;
  zhEl.lang = 'zh-CN';
  zhEl.textContent = zh;
  el.append(enEl, zhEl);
  return el;
}

function setPair(el: HTMLElement | null, en: string, zh: string): void {
  if (!el) return;
  const enEl = document.createElement('span');
  enEl.className = 'login-track__en i18n-en';
  enEl.textContent = en;
  const zhEl = document.createElement('span');
  zhEl.lang = 'zh-CN';
  zhEl.textContent = zh;
  el.replaceChildren(enEl, zhEl);
}

function nextText(view: LoginTrackView, locale: 'en' | 'zh'): string {
  if (view.done) return t('track.done', locale);
  return fill(t('track.next', locale), view.day);
}

function claimText(view: LoginTrackView, locale: 'en' | 'zh'): string {
  return t(view.canClaim ? 'track.claim' : 'track.claimed', locale);
}

function tileElement(tile: LoginTrackTile, view: LoginTrackView): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `login-tile login-tile--${tile.state}`;
  btn.dataset.loginDay = String(tile.day);
  btn.dataset.day = String(tile.day);
  btn.dataset.state = tile.state;
  btn.dataset.reward = String(tile.reward);
  const active = tile.state === 'today' && view.canClaim;
  btn.disabled = !active;
  if (active) btn.dataset.loginAction = 'claim';
  const dayEn = fill(t('track.day', 'en'), tile.day);
  const dayZh = fill(t('track.day', 'zh'), tile.day);
  const amountEn = `${tile.reward} SPARKS`;
  const amountZh = `${tile.reward} 火花`;
  const stateLabelEn = tile.state === 'done' ? t('track.claimed', 'en') : tile.state === 'today' ? t('track.claim', 'en') : '';
  const stateLabelZh = tile.state === 'done' ? t('track.claimed', 'zh') : tile.state === 'today' ? t('track.claim', 'zh') : '';
  btn.setAttribute(
    'aria-label',
    `${dayEn} · ${amountEn} · ${stateLabelEn} / ${dayZh} · ${amountZh} · ${stateLabelZh}`,
  );
  btn.setAttribute('aria-disabled', String(!active));

  const day = pairTag('span', 'login-tile__day', dayEn, dayZh);
  day.removeAttribute('class');
  day.className = 'login-tile__day';
  const amountWrap = document.createElement('span');
  amountWrap.className = 'login-tile__amount';
  const amountEnEl = document.createElement('span');
  amountEnEl.className = 'login-tile__amount-en login-track__en i18n-en';
  amountEnEl.textContent = amountEn;
  const amountZhEl = document.createElement('span');
  amountZhEl.className = 'login-tile__amount-zh';
  amountZhEl.lang = 'zh-CN';
  amountZhEl.textContent = amountZh;
  amountWrap.append(amountEnEl, amountZhEl);
  btn.append(day, amountWrap);

  if (tile.check) {
    const check = document.createElement('span');
    check.className = 'login-tile__check';
    check.setAttribute('aria-hidden', 'true');
    check.textContent = '✓';
    btn.appendChild(check);
  } else if (tile.state === 'today') {
    const state = document.createElement('span');
    state.className = 'login-tile__state';
    const en = document.createElement('span');
    en.className = 'login-track__en i18n-en';
    en.textContent = t('track.claim', 'en');
    const zh = document.createElement('span');
    zh.lang = 'zh-CN';
    zh.textContent = t('track.claim', 'zh');
    state.append(en, zh);
    btn.appendChild(state);
  }
  return btn;
}

/** Daily Hub first card: title, total line, seven tiles, CLAIM 280x56, next line and notes. */
export function loginTrackCardElement(view: LoginTrackView): HTMLLIElement {
  const li = document.createElement('li');
  li.id = 'login-track-card';
  li.className = `daily-row daily-row--login login-track${view.done ? ' is-done' : ''}`;
  li.dataset.row = 'login_track';
  li.dataset.state = view.status;
  li.dataset.day = String(view.day);
  li.dataset.canClaim = String(view.canClaim);

  const head = document.createElement('div');
  head.className = 'login-track__head';
  head.appendChild(pairTag('h3', 'login-track__title', t('track.title', 'en'), t('track.title', 'zh')));
  head.appendChild(
    pairTag(
      'p',
      'login-track__total',
      fill(t('track.total', 'en'), view.total),
      fill(t('track.total', 'zh'), view.total),
    ),
  );

  const tiles = document.createElement('div');
  tiles.className = 'login-track__tiles';
  tiles.setAttribute('role', 'group');
  tiles.setAttribute('aria-label', `${t('track.title', 'en')} · ${t('track.title', 'zh')}`);
  for (const tile of view.tiles) tiles.appendChild(tileElement(tile, view));

  const claimBtn = document.createElement('button');
  claimBtn.type = 'button';
  claimBtn.id = 'btn-login-track-claim';
  claimBtn.className = 'login-track__claim';
  claimBtn.dataset.loginAction = 'claim';
  claimBtn.dataset.state = view.status;
  claimBtn.disabled = !view.canClaim;
  claimBtn.setAttribute('aria-label', `${claimText(view, 'en')} · ${claimText(view, 'zh')}`);
  setPair(claimBtn, claimText(view, 'en'), claimText(view, 'zh'));

  const next = document.createElement('p');
  next.id = 'login-track-next';
  next.className = 'login-track__next';
  setPair(next, nextText(view, 'en'), nextText(view, 'zh'));

  const notes = document.createElement('div');
  notes.className = 'login-track__notes';
  const hint = pairTag('span', 'login-track__hint', t('track.hint', 'en'), t('track.hint', 'zh'));
  const miss = pairTag('span', 'login-track__miss', t('track.missNote', 'en'), t('track.missNote', 'zh'));
  notes.append(hint, miss);

  li.append(head, tiles, claimBtn, next, notes);
  return li;
}

/** Update the small Home card entry. The whole card is a button that opens the Daily Hub. */
export function updateHomeLoginTrack(view: LoginTrackView): void {
  const card = document.getElementById('menu-login-track');
  if (!card) return;
  card.dataset.state = view.status;
  card.dataset.day = String(view.day);
  card.dataset.canClaim = String(view.canClaim);
  card.dataset.loginKeys = `${LOGIN_TRACK_KEYS.day},${LOGIN_TRACK_KEYS.lastClaim}`;
  const nextEl = document.getElementById('menu-login-next');
  setPair(nextEl, nextText(view, 'en'), nextText(view, 'zh'));
  const claimEl = document.getElementById('menu-login-claim');
  if (claimEl) {
    claimEl.dataset.state = view.status;
    setPair(claimEl, claimText(view, 'en'), claimText(view, 'zh'));
  }
  const titleEn = t('track.title', 'en');
  const titleZh = t('track.title', 'zh');
  card.setAttribute('aria-label', `${titleEn} · ${titleZh} · ${nextText(view, 'en')} · ${nextText(view, 'zh')} · ${claimText(view, 'en')} · ${claimText(view, 'zh')}`);
}
