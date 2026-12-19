-- Auto-hidden leaderboard names. Scores stay in the scores table; every board
-- query skips names with hidden = 1. Reports on 5 different UTC+8 days in the
-- last 90 days set this flag. The Worker also creates this table on the first
-- API request.
-- Restore a hidden name (names are stored lower-case):
--   UPDATE leaderboard_hidden_names SET hidden = 0 WHERE name = 'badname';
CREATE TABLE IF NOT EXISTS leaderboard_hidden_names (
  name TEXT PRIMARY KEY,
  hidden INTEGER NOT NULL DEFAULT 1,
  hidden_at INTEGER NOT NULL
);
