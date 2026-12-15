-- NEON DODGE shared leaderboard (Cloudflare D1).
-- The Worker also runs these CREATE IF NOT EXISTS statements on the first API
-- request, so the remote D1 gets this schema on deploy without a manual step.

CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  score INTEGER NOT NULL CHECK (score >= 0 AND score <= 1000000),
  mode TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  day TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scores_rank
  ON scores (score DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_scores_day_rank
  ON scores (day, score DESC, created_at ASC);

-- Per-IP insert limiter (one insert per 3 seconds), shared across Worker isolates.
CREATE TABLE IF NOT EXISTS rate_limits (
  ip TEXT PRIMARY KEY,
  last_at INTEGER NOT NULL
);

-- Per-IP insert limiter (one insert per 3 seconds), shared across Worker isolates.
CREATE TABLE IF NOT EXISTS rate_limits (
  ip TEXT PRIMARY KEY,
  last_at INTEGER NOT NULL
);
