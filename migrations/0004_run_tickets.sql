-- Run tickets for verified leaderboard scores.
-- A ticket is created by POST /api/runs/start and can submit one score ever.
-- The Worker also adds these columns/tables idempotently on first API request.

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  name TEXT,
  started_at INTEGER,
  seed INTEGER,
  sim_version INTEGER,
  used INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_runs_started ON runs (started_at);

-- Scores submitted with a run ticket are verified = 1. Cached clients that send
-- no run id are stored with verified = 0 and kept out of the public top 20.
ALTER TABLE scores ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE scores ADD COLUMN run_id TEXT;

-- Existing scores predate run tickets: keep the real legacy rows visible and
-- remove the old QA junk rows.
UPDATE scores SET verified = 1 WHERE name NOT LIKE 'QATMP%';
DELETE FROM scores WHERE name LIKE 'QATMP%';

CREATE UNIQUE INDEX IF NOT EXISTS idx_scores_run_id
  ON scores (run_id) WHERE run_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_scores_verified_rank
  ON scores (verified, score DESC, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_scores_verified_day_rank
  ON scores (verified, day, score DESC, created_at ASC);
