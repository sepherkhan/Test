/**
 * QUIET DAILY HUB (PASS H item 3).
 *
 * One Settings switch hides the daily quest and login-track badge dots on the
 * Home Daily Hub card until the player opens Daily Hub for this launch. It only
 * reads the progress / login keys and writes its own nd.set.quietHub flag.
 * Progress, rewards and claim state are never changed here.
 */

export const QUIET_HUB_KEY = 'nd.set.quietHub';

/** Keys this feature may read. None of them are written by this module. */
export const QUIET_HUB_READ_KEYS = Object.freeze({
  questDay: 'nd.qday',
  questProgress: 'nd.qprog',
  questClaims: 'nd.qclaim',
  loginDay: 'nd.st.loginDay',
  loginLastClaim: 'nd.st.loginLastClaim',
});

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const QUEST_IDS = ['run', 'dodge', 'level'] as const;
const QUEST_GOALS: Readonly<Record<(typeof QUEST_IDS)[number], number>> = Object.freeze({
  run: 2,
  dodge: 60,
  level: 1,
});

export interface QuietHubDots {
  quest: boolean;
  login: boolean;
}

function safeGet(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined') window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the switch still works for this screen only.
  }
}

function isDateKey(value: string): boolean {
  return DATE_RE.test(value);
}

function localDateKey(now: number = Date.now()): string {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Read nd.set.quietHub. Missing or malformed means off (default false). */
export function readQuietHub(): boolean {
  const raw = safeGet(QUIET_HUB_KEY);
  if (raw === null) return false;
  const value = raw.trim().toLowerCase();
  return value === 'true' || value === '1' || value === 'on';
}

/** Write nd.set.quietHub as a boolean string. Called only on the Settings toggle. */
export function writeQuietHub(on: boolean): boolean {
  const value = Boolean(on);
  safeSet(QUIET_HUB_KEY, value ? 'true' : 'false');
  return value;
}

function parseProgress(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const id of QUEST_IDS) {
      const value = (parsed as Record<string, unknown>)[id];
      const n = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;
      out[id] = Math.max(0, n);
    }
    return out;
  } catch {
    return {};
  }
}

function parseClaims(raw: string | null): Set<string> {
  const claims = new Set<string>();
  if (!raw) return claims;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return claims;
    for (const item of parsed) {
      if (typeof item === 'string' && (QUEST_IDS as readonly string[]).includes(item)) claims.add(item);
    }
  } catch {
    // Malformed claims: treat as unclaimed.
  }
  return claims;
}

/**
 * Normal badge-dot rules, read directly from storage without writing.
 * - Daily quest dot: today's quests still have a reached goal that is not claimed.
 *   An older nd.qday is treated as the next day, where the old quests are done/reset.
 * - Login-track dot: the next login reward is ready today (not claimed today and
 *   not clock-blocked by a future last-claim date).
 */
export function readQuietHubDots(today?: string | null, now: number = Date.now()): QuietHubDots {
  const dayKey = today && isDateKey(today) ? today : localDateKey(now);

  const storedQuestDay = (safeGet(QUIET_HUB_READ_KEYS.questDay) ?? '').trim();
  let quest = false;
  if (isDateKey(storedQuestDay) && storedQuestDay >= dayKey) {
    const progress = parseProgress(safeGet(QUIET_HUB_READ_KEYS.questProgress));
    const claims = parseClaims(safeGet(QUIET_HUB_READ_KEYS.questClaims));
    quest = QUEST_IDS.some((id) => (progress[id] ?? 0) >= QUEST_GOALS[id] && !claims.has(id));
  }

  const lastClaimRaw = (safeGet(QUIET_HUB_READ_KEYS.loginLastClaim) ?? '').trim();
  const lastClaim = isDateKey(lastClaimRaw) ? lastClaimRaw : '';
  const login = lastClaim === '' || lastClaim < dayKey;

  return { quest, login };
}

export interface QuietHubVisibility extends QuietHubDots {
  /** True while the quiet setting suppresses both dots before Daily Hub opens. */
  hiddenByQuiet: boolean;
  normal: QuietHubDots;
}

/**
 * Apply the launch rule: quiet on + not opened yet hides both dots.
 * After Daily Hub opens once in this launch, dots follow normal rules.
 */
export function quietHubVisibility(
  quietOn: boolean,
  openedThisLaunch: boolean,
  today?: string | null,
  now: number = Date.now(),
): QuietHubVisibility {
  const normal = readQuietHubDots(today, now);
  const hiddenByQuiet = Boolean(quietOn) && !openedThisLaunch;
  return {
    quest: hiddenByQuiet ? false : normal.quest,
    login: hiddenByQuiet ? false : normal.login,
    hiddenByQuiet,
    normal,
  };
}
