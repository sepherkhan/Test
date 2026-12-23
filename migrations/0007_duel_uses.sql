-- Duel power-up triggers: server-authoritative one use per seat per slot.
-- The Worker also runs CREATE TABLE IF NOT EXISTS on the first API request.
CREATE TABLE IF NOT EXISTS duel_uses (
  match_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  slot_index INTEGER NOT NULL,
  power TEXT NOT NULL,
  used_at INTEGER NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  hazards_skipped INTEGER NOT NULL DEFAULT 0,
  ended_at INTEGER,
  PRIMARY KEY (match_id, player_id, slot_index)
);

CREATE INDEX IF NOT EXISTS idx_duel_uses_match ON duel_uses (match_id, used_at);
