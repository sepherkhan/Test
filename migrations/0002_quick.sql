-- QUICK MATCH (live 1v1 versus a random player) on Cloudflare D1.
-- The Worker also runs these CREATE IF NOT EXISTS statements on the first API
-- request, so the remote D1 gets this schema on deploy without a manual step.

-- Queue: one row per player. `waiting` rows expire after 30 s; polling slides
-- the TTL (at most one write every 5 s). `claimed` rows point at a match.
CREATE TABLE IF NOT EXISTS queue (
  player_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('waiting', 'claimed')),
  match_id TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_queue_waiting
  ON queue (state, expires_at, created_at);

-- Matches: same seed and fixed 60 Hz sim for both players.
CREATE TABLE IF NOT EXISTS matches (
  match_id TEXT PRIMARY KEY,
  parent_id TEXT,
  seed INTEGER NOT NULL,
  target INTEGER NOT NULL DEFAULT 0,
  player_a TEXT NOT NULL,
  player_b TEXT NOT NULL,
  name_a TEXT NOT NULL,
  name_b TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ready', 'racing', 'finished', 'abandoned')),
  created_at INTEGER NOT NULL,
  start_at INTEGER,
  ends_at INTEGER,
  deadline_at INTEGER,
  ready_a INTEGER NOT NULL DEFAULT 0,
  ready_b INTEGER NOT NULL DEFAULT 0,
  finished_at INTEGER,
  winner TEXT,
  reason TEXT,
  rematch_a INTEGER NOT NULL DEFAULT 0,
  rematch_b INTEGER NOT NULL DEFAULT 0,
  rematch_closed INTEGER NOT NULL DEFAULT 0,
  rematch_match TEXT,
  rematch_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_matches_status_created
  ON matches (status, created_at);

CREATE INDEX IF NOT EXISTS idx_matches_player_a
  ON matches (player_a, created_at);

CREATE INDEX IF NOT EXISTS idx_matches_player_b
  ON matches (player_b, created_at);

-- Per-player result: progress updates fill score/t_ms; /result sets final=1
-- and finished=1. At the deadline, missing sides are finalized with their last
-- score and finished=0. A final row is immutable.
CREATE TABLE IF NOT EXISTS results (
  match_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  side TEXT NOT NULL CHECK (side IN ('a', 'b')),
  score INTEGER NOT NULL DEFAULT 0,
  t_ms INTEGER NOT NULL DEFAULT 0,
  final INTEGER NOT NULL DEFAULT 0,
  finished INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (match_id, player_id)
);
