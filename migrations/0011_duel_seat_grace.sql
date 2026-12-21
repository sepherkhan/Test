-- Duel seat grace and bounded cleanup support.
-- The Worker runs CREATE ... IF NOT EXISTS and adds missing rooms columns on
-- the first API request, so this file is safe to apply more than once.
-- Existing databases without the presence columns get them from ensureSchema;
-- SQLite has no ADD COLUMN IF NOT EXISTS statement.

CREATE TABLE IF NOT EXISTS rooms (
  code TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  guest_id TEXT,
  guest_name TEXT,
  bot INTEGER NOT NULL DEFAULT 0,
  bot_tier TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL CHECK (status IN ('open', 'racing', 'closed')),
  seed INTEGER NOT NULL,
  match_id TEXT,
  round_no INTEGER NOT NULL DEFAULT 1,
  start_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL DEFAULT 0,
  owner_last_seen INTEGER NOT NULL DEFAULT 0,
  guest_last_seen INTEGER,
  waiting_since INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rooms_status_expires ON rooms (status, expires_at);
CREATE INDEX IF NOT EXISTS idx_rooms_owner ON rooms (owner_id, updated_at);
