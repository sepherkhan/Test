/**
 * DUEL POWER-UP rules shared by the Worker and the browser.
 *
 * Server-authoritative slot schedule, effects, cooldowns and accepted score.
 * Plain ESM JavaScript so the Worker imports it directly and Vite bundles it.
 * No timers live here: every function takes an explicit server timestamp.
 */

export const DUEL_POWERUP_ORDER = Object.freeze(['shield', 'blink', 'slow', 'surge']);

export const DUEL_POWERUPS = Object.freeze({
  shield: Object.freeze({
    kind: 'shield',
    key: 'pu.shield',
    color: '#35F2FF',
    rgb: '53,242,255',
    durationMs: 8_000,
    cooldownMs: 15_000,
    maxHazards: 0,
    hazardSpeed: 1,
    scoreFactor: 1,
    startLagMs: 0,
    onePerSlot: false,
  }),
  blink: Object.freeze({
    kind: 'blink',
    key: 'pu.blink',
    color: '#FFD36B',
    rgb: '255,211,107',
    durationMs: 6_000,
    cooldownMs: 20_000,
    maxHazards: 2,
    hazardSpeed: 1,
    scoreFactor: 1,
    startLagMs: 0,
    onePerSlot: true,
  }),
  slow: Object.freeze({
    kind: 'slow',
    key: 'pu.slow',
    color: '#8A5CFF',
    rgb: '138,92,255',
    durationMs: 3_000,
    cooldownMs: 0,
    maxHazards: 0,
    hazardSpeed: 0.75,
    scoreFactor: 1,
    startLagMs: 70,
    onePerSlot: true,
  }),
  surge: Object.freeze({
    kind: 'surge',
    key: 'pu.surge',
    color: '#FF3EA5',
    rgb: '255,62,165',
    durationMs: 2_500,
    cooldownMs: 0,
    maxHazards: 0,
    hazardSpeed: 1,
    scoreFactor: 1.5,
    startLagMs: 0,
    onePerSlot: true,
  }),
});

export const DUEL_POWERUP_FIRST_TIMES_MS = Object.freeze([20_000, 42_000, 64_000, 86_000]);
export const DUEL_POWERUP_FIRST_MS = 20_000;
export const DUEL_POWERUP_GAP_MS = 22_000;
export const DUEL_POWERUP_EARLY_MS = 1_000;
export const DUEL_POWERUP_WAITING_MS = 1_000;
export const DUEL_POWERUP_MATCH_MS = 300_000;
export const DUEL_POWERUP_HUD_HEIGHT_PX = 44;

/** Full public schedule for a duel starting at startAtMs. */
export function duelPowerupSchedule(startAtMs, matchMs = DUEL_POWERUP_MATCH_MS) {
  const start = typeof startAtMs === 'number' && Number.isFinite(startAtMs) ? startAtMs : 0;
  const cap = typeof matchMs === 'number' && Number.isFinite(matchMs) ? Math.max(0, matchMs) : DUEL_POWERUP_MATCH_MS;
  const offsets = [];
  for (const t of DUEL_POWERUP_FIRST_TIMES_MS) if (t < cap) offsets.push(t);
  let next = DUEL_POWERUP_FIRST_TIMES_MS[DUEL_POWERUP_FIRST_TIMES_MS.length - 1] + DUEL_POWERUP_GAP_MS;
  while (next < cap) {
    offsets.push(next);
    next += DUEL_POWERUP_GAP_MS;
  }
  return offsets.map((offsetMs, index) => {
    const kind = duelPowerForSlot(index);
    const def = DUEL_POWERUPS[kind];
    return {
      index,
      at: start + offsetMs,
      offsetMs,
      kind,
      color: def.color,
      durationMs: def.durationMs,
      cooldownMs: def.cooldownMs,
    };
  });
}

/** Power-up kind for a zero-based slot index. Order cycles every four slots. */
export function duelPowerForSlot(index) {
  const n = Number.isFinite(index) ? Math.floor(index) : 0;
  const safe = ((n % DUEL_POWERUP_ORDER.length) + DUEL_POWERUP_ORDER.length) % DUEL_POWERUP_ORDER.length;
  return DUEL_POWERUP_ORDER[safe];
}

/** Server time of slot `index`. */
export function duelSlotAt(startAtMs, index) {
  const start = typeof startAtMs === 'number' && Number.isFinite(startAtMs) ? startAtMs : 0;
  const n = Number.isFinite(index) ? Math.max(0, Math.floor(index)) : 0;
  return start + DUEL_POWERUP_FIRST_MS + n * DUEL_POWERUP_GAP_MS;
}

/** Countdown seconds to one slot time, rounded up, clamped at 0. */
export function duelSlotCountdownSec(startAtMs, index, serverNowMs) {
  const at = duelSlotAt(startAtMs, index);
  const now = typeof serverNowMs === 'number' && Number.isFinite(serverNowMs) ? serverNowMs : 0;
  return Math.max(0, Math.ceil((at - now) / 1000));
}

/**
 * HUD timing for a server snapshot. Before the first slot starts, slot 0 is
 * shown as the current (pending) slot. At each slot time the current slot
 * advances. `next` is the following slot and its server-time countdown.
 */
export function duelHudTiming(startAtMs, serverNowMs, matchMs = DUEL_POWERUP_MATCH_MS) {
  const start = typeof startAtMs === 'number' && Number.isFinite(startAtMs) ? startAtMs : null;
  const now = typeof serverNowMs === 'number' && Number.isFinite(serverNowMs) ? serverNowMs : 0;
  if (start === null) {
    return {
      startAt: null,
      serverNow: now,
      elapsedMs: 0,
      schedule: [],
      currentIndex: 0,
      nextIndex: 1,
      currentSlot: null,
      nextSlot: null,
      currentCountdownSec: 0,
      nextCountdownSec: 0,
    };
  }
  const schedule = duelPowerupSchedule(start, matchMs);
  const elapsedMs = Math.max(0, now - start);
  const started = schedule.filter((slot) => slot.at <= now).length;
  const currentIndex = started === 0 ? 0 : started - 1;
  const nextIndex = currentIndex + 1;
  const currentSlot = schedule[currentIndex] ?? null;
  const nextSlot = schedule[nextIndex] ?? null;
  const slotView = (slot) => {
    if (!slot) return null;
    const def = DUEL_POWERUPS[slot.kind];
    return {
      ...slot,
      nameKey: def.key,
      label: slot.kind.toUpperCase(),
      timeLeftMs: Math.max(0, slot.at - now),
      countdownSec: Math.max(0, Math.ceil((slot.at - now) / 1000)),
      started: now >= slot.at,
    };
  };
  return {
    startAt: start,
    serverNow: now,
    elapsedMs,
    schedule: schedule.map(slotView),
    currentIndex,
    nextIndex,
    currentSlot: slotView(currentSlot),
    nextSlot: slotView(nextSlot),
    currentCountdownSec: currentSlot ? Math.max(0, Math.ceil((currentSlot.at - now) / 1000)) : 0,
    nextCountdownSec: nextSlot ? Math.max(0, Math.ceil((nextSlot.at - now) / 1000)) : 0,
  };
}

/** Effect start/end server timestamps for a confirmed use. */
export function duelPowerEffectWindow(kind, confirmAtMs) {
  const def = DUEL_POWERUPS[kind] ?? DUEL_POWERUPS.shield;
  const confirmAt = typeof confirmAtMs === 'number' && Number.isFinite(confirmAtMs) ? confirmAtMs : 0;
  const startsAt = confirmAt + def.startLagMs;
  return { startsAt, endsAt: startsAt + def.durationMs };
}

/** Cooldown remaining for one power kind, from the player's latest use. */
export function duelCooldownRemainingMs(kind, lastUsedAtMs, serverNowMs) {
  const def = DUEL_POWERUPS[kind];
  if (!def || def.cooldownMs <= 0) return 0;
  if (typeof lastUsedAtMs !== 'number' || !Number.isFinite(lastUsedAtMs)) return 0;
  const now = typeof serverNowMs === 'number' && Number.isFinite(serverNowMs) ? serverNowMs : 0;
  return Math.max(0, Math.min(def.cooldownMs, lastUsedAtMs + def.cooldownMs - now));
}

/** Active server-confirmed effect from use rows. Blink ends at 2 skips or 6 s. */
export function duelActiveEffect(uses, serverNowMs) {
  const now = typeof serverNowMs === 'number' && Number.isFinite(serverNowMs) ? serverNowMs : 0;
  let best = null;
  for (const use of Array.isArray(uses) ? uses : []) {
    if (!use) continue;
    const kind = String(use.power ?? use.kind ?? '');
    const def = DUEL_POWERUPS[kind];
    if (!def) continue;
    const startsAt = Number(use.starts_at ?? use.startsAt ?? NaN);
    let endsAt = Number(use.ends_at ?? use.endsAt ?? NaN);
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt)) continue;
    if (kind === 'blink' && Number(use.hazards_skipped ?? use.hazardsSkipped ?? 0) >= def.maxHazards) {
      endsAt = Math.min(endsAt, Number(use.ended_at ?? use.endedAt ?? endsAt));
    }
    if (now < startsAt || now >= endsAt) continue;
    const durationMs = Math.max(1, def.durationMs);
    const remainingMs = Math.max(0, endsAt - now);
    const effect = {
      kind,
      color: def.color,
      slotIndex: Number(use.slot_index ?? use.slotIndex ?? 0),
      startsAt,
      endsAt,
      durationMs,
      remainingMs,
      fraction: Math.max(0, Math.min(1, remainingMs / durationMs)),
      hazardsSkipped: Number(use.hazards_skipped ?? use.hazardsSkipped ?? 0),
      maxHazards: def.maxHazards,
      hazardSpeed: def.hazardSpeed,
      scoreFactor: def.scoreFactor,
    };
    if (!best || startsAt > best.startsAt) best = effect;
  }
  return best;
}

/**
 * Validate one trigger request against server time, the schedule, one use
 * per slot and cooldowns. `uses` is every player's use row for this match.
 */
export function evaluateDuelPowerUse(input) {
  const startAt = Number(input?.startAt);
  const serverNow = Number(input?.serverNow);
  const playerId = String(input?.playerId ?? '');
  const uses = Array.isArray(input?.uses) ? input.uses : [];
  const matchMs =
    typeof input?.matchMs === 'number' && Number.isFinite(input.matchMs) ? input.matchMs : DUEL_POWERUP_MATCH_MS;
  if (!Number.isFinite(startAt) || !Number.isFinite(serverNow) || !playerId) {
    return { ok: false, error: 'invalid_request', status: 400 };
  }
  const schedule = duelPowerupSchedule(startAt, matchMs);
  if (schedule.length === 0) return { ok: false, error: 'no_slot', status: 409 };
  const elapsedMs = serverNow - startAt;
  if (elapsedMs < -DUEL_POWERUP_GAP_MS) return { ok: false, error: 'not_started', status: 409 };
  if (elapsedMs > matchMs + 15_000) return { ok: false, error: 'late', status: 409 };

  // Pick the slot the client asked for, or the current slot when omitted.
  const timing = duelHudTiming(startAt, serverNow, matchMs);
  let slotIndex = timing.currentIndex;
  if (input && input.slotIndex !== undefined && input.slotIndex !== null) {
    const raw = Number(input.slotIndex);
    if (!Number.isInteger(raw) || raw < 0 || raw >= schedule.length) {
      return { ok: false, error: 'no_slot', status: 400 };
    }
    slotIndex = raw;
  }
  const slot = schedule[slotIndex];
  if (!slot) return { ok: false, error: 'no_slot', status: 409 };
  const def = DUEL_POWERUPS[slot.kind];

  // Reject use more than 1,000 ms before the slot time.
  if (serverNow < slot.at - DUEL_POWERUP_EARLY_MS) {
    return { ok: false, error: 'early', status: 409, slotIndex };
  }
  // A slot older than the current one has expired.
  if (slotIndex < timing.currentIndex) {
    return { ok: false, error: 'slot_expired', status: 409, slotIndex };
  }
  // One trigger per seat per slot.
  const mine = uses.filter((u) => String(u.player_id ?? u.playerId ?? '') === playerId);
  const usedSlot = mine.find((u) => Number(u.slot_index ?? u.slotIndex) === slotIndex);
  // Cooldown for the same power, from the latest server use. A second tap
  // inside the SHIELD (15 s) or BLINK (20 s) window is blocked as cooldown.
  let lastUseAt = null;
  let lastSlot = -1;
  for (const u of mine) {
    if (String(u.power ?? u.kind ?? '') !== slot.kind) continue;
    const uSlot = Number(u.slot_index ?? u.slotIndex ?? 0);
    if (uSlot > lastSlot) {
      lastSlot = uSlot;
      lastUseAt = Number(u.used_at ?? u.usedAt ?? 0);
    }
  }
  const cooldownMs = duelCooldownRemainingMs(slot.kind, lastUseAt, serverNow);
  if (cooldownMs > 0) {
    return { ok: false, error: 'cooldown', status: 409, slotIndex, cooldownMs };
  }
  if (usedSlot) {
    return { ok: false, error: 'slot_used', status: 409, slotIndex };
  }
  const window = duelPowerEffectWindow(slot.kind, serverNow);
  return {
    ok: true,
    slotIndex,
    kind: slot.kind,
    power: slot.kind,
    color: def.color,
    usedAt: serverNow,
    startsAt: window.startsAt,
    endsAt: window.endsAt,
    durationMs: def.durationMs,
    cooldownMs: def.cooldownMs,
    earlyMs: Math.max(0, slot.at - serverNow),
  };
}

/** Current slot readiness/status for one seat. */
export function duelSeatPowerState(input) {
  const timing = duelHudTiming(input?.startAt, input?.serverNow, input?.matchMs);
  const current = timing.currentSlot;
  const mine = (Array.isArray(input?.uses) ? input.uses : []).filter(
    (u) => String(u.player_id ?? u.playerId ?? '') === String(input?.playerId ?? ''),
  );
  const active = duelActiveEffect(mine, timing.serverNow);
  if (!current) {
    return {
      current: null,
      next: timing.nextSlot,
      effect: null,
      cooldownMs: 0,
      cooldownSec: 0,
      cooldownFraction: 0,
      canUse: false,
      usedThisSlot: false,
      status: 'waiting',
    };
  }
  const usedThisSlot = mine.some((u) => Number(u.slot_index ?? u.slotIndex) === current.index);
  let lastUseAt = null;
  let lastSlot = -1;
  for (const u of mine) {
    if (String(u.power ?? u.kind ?? '') !== current.kind) continue;
    const uSlot = Number(u.slot_index ?? u.slotIndex ?? 0);
    if (uSlot > lastSlot) {
      lastSlot = uSlot;
      lastUseAt = Number(u.used_at ?? u.usedAt ?? 0);
    }
  }
  const cooldownMs = duelCooldownRemainingMs(current.kind, lastUseAt, timing.serverNow);
  const def = DUEL_POWERUPS[current.kind];
  const cooldownFraction = cooldownMs > 0 && def.cooldownMs > 0 ? 1 - cooldownMs / def.cooldownMs : 0;
  const withinWindow = timing.serverNow >= current.at - DUEL_POWERUP_EARLY_MS;
  const canUse = withinWindow && !usedThisSlot && cooldownMs <= 0 && !active;
  let status = 'pending';
  if (active) status = 'active';
  else if (canUse) status = 'ready';
  else if (cooldownMs > 0) status = 'cooldown';
  else if (usedThisSlot) status = 'used';
  else if (!withinWindow) status = 'pending';
  return {
    current,
    next: timing.nextSlot,
    effect: active,
    cooldownMs,
    cooldownSec: cooldownMs > 0 ? Math.ceil(cooldownMs / 1000) : 0,
    cooldownFraction: Math.max(0, Math.min(1, cooldownFraction)),
    canUse,
    usedThisSlot,
    slotTimeLeftMs: Math.max(0, current.at - timing.serverNow),
    slotCountdownSec: Math.max(0, Math.ceil((current.at - timing.serverNow) / 1000)),
    status,
  };
}

/**
 * Full server state returned by GET state and POST use.
 * `uses` holds all rows for the match; `viewerId` selects own/opponent sides.
 */
export function buildDuelPowerState(input) {
  const timing = duelHudTiming(input?.startAt, input?.serverNow, input?.matchMs);
  const uses = Array.isArray(input?.uses) ? input.uses : [];
  const viewerId = String(input?.viewerId ?? '');
  const side = input?.side === 'b' ? 'b' : 'a';
  const ownerId = String(input?.ownerId ?? '');
  const guestId = input?.guestId === null || input?.guestId === undefined ? null : String(input.guestId);
  const opponentId = side === 'a' ? guestId : ownerId;
  const own = duelSeatPowerState({
    startAt: input?.startAt,
    serverNow: input?.serverNow,
    matchMs: input?.matchMs,
    playerId: viewerId,
    uses,
  });
  const foeUses = opponentId ? uses.filter((u) => String(u.player_id ?? u.playerId ?? '') === opponentId) : [];
  const foeActive = duelActiveEffect(foeUses, timing.serverNow);
  const opponentName = String(input?.opponentName ?? (input?.bot ? 'Computer' : 'Opponent'));
  return {
    matchId: String(input?.matchId ?? ''),
    startAt: timing.startAt,
    endsAt: Number.isFinite(Number(input?.endsAt)) ? Number(input.endsAt) : null,
    serverNow: timing.serverNow,
    elapsedMs: timing.elapsedMs,
    side,
    ownerSide: 'a',
    schedule: timing.schedule,
    currentSlot: timing.currentSlot,
    nextSlot: timing.nextSlot,
    currentIndex: timing.currentIndex,
    nextIndex: timing.nextIndex,
    nextCountdownSec: timing.nextCountdownSec,
    own: {
      side,
      playerId: viewerId,
      effect: own.effect,
      cooldownMs: own.cooldownMs,
      cooldownSec: own.cooldownSec,
      cooldownFraction: own.cooldownFraction,
      canUse: own.canUse,
      usedThisSlot: own.usedThisSlot,
      status: own.status,
      slotTimeLeftMs: own.slotTimeLeftMs ?? 0,
      slotCountdownSec: own.slotCountdownSec ?? 0,
    },
    opponent: {
      name: opponentName,
      bot: Boolean(input?.bot),
      effect: foeActive,
    },
  };
}

// ---------------------------------------------------------------------------
// Accepted score (survival scoring matches src/game/quickRun.ts).
// ---------------------------------------------------------------------------

const SCORE_LEVELS = Object.freeze([
  [0, 1.0],
  [30, 1.2],
  [75, 1.5],
  [120, 1.8],
  [165, 2.2],
  [210, 2.6],
  [240, 2.6],
]);

function scoreLevelFor(timeSec) {
  let out = 1;
  for (let i = 0; i < SCORE_LEVELS.length; i++) {
    if (timeSec >= SCORE_LEVELS[i][0]) out = i + 1;
  }
  return out;
}

function scoreMultiplierFor(timeSec) {
  const t = Math.max(0, timeSec);
  if (t < 240) {
    const level = scoreLevelFor(t);
    return SCORE_LEVELS[level - 1][1];
  }
  return Math.min(5.0, 2.6 + 0.05 * Math.floor((t - 240) / 30));
}

function scoreRateAt(timeSec) {
  const t = Math.max(0, Math.min(300, timeSec));
  const level = scoreLevelFor(t);
  return (12 + 2.5 * (level - 1)) * scoreMultiplierFor(t);
}

/** Deterministic base survival score after ms, matching quickScoreForTime. */
export function duelBaseScoreForTime(ms) {
  const safeMs = typeof ms === 'number' && Number.isFinite(ms) ? Math.max(0, Math.min(300_000, ms)) : 0;
  const steps = Math.max(0, Math.min(18_000, Math.floor((safeMs / 1000) * 60 + 1e-9)));
  let score = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / 60;
    score += scoreRateAt(t) / 60;
  }
  return Math.max(0, Math.floor(score));
}

/**
 * Server accepted score for a duel room result. Base survival score comes
 * from tMs; each server-confirmed SURGE window adds x1.5 to the base gain
 * earned inside that window. Client-submitted points cannot add free score.
 */
export function duelAcceptedScore(tMs, startAtMs, uses) {
  const safeMs = typeof tMs === 'number' && Number.isFinite(tMs) ? Math.max(0, Math.min(300_000, tMs)) : 0;
  const startAt = typeof startAtMs === 'number' && Number.isFinite(startAtMs) ? startAtMs : null;
  if (startAt === null) return duelBaseScoreForTime(safeMs);
  const windows = [];
  for (const use of Array.isArray(uses) ? uses : []) {
    if (String(use?.power ?? use?.kind ?? '') !== 'surge') continue;
    const startsAt = Number(use?.starts_at ?? use?.startsAt ?? NaN);
    const endsAt = Number(use?.ends_at ?? use?.endsAt ?? NaN);
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt) || endsAt <= startsAt) continue;
    windows.push([startsAt - startAt, endsAt - startAt]);
  }
  if (windows.length === 0) return duelBaseScoreForTime(safeMs);
  const steps = Math.max(0, Math.min(18_000, Math.floor((safeMs / 1000) * 60 + 1e-9)));
  let score = 0;
  for (let i = 1; i <= steps; i++) {
    const stepMs = (i * 1000) / 60;
    let factor = 1;
    for (const [from, to] of windows) {
      if (stepMs >= from && stepMs < to) {
        factor = 1.5;
        break;
      }
    }
    score += (scoreRateAt(i / 60) / 60) * factor;
  }
  return Math.max(0, Math.floor(score));
}

/** True when a blink skip reaches the two-hazard cap. */
export function duelBlinkEndsNow(kind, hazardsSkipped) {
  return kind === 'blink' && Number(hazardsSkipped) >= DUEL_POWERUPS.blink.maxHazards;
}
