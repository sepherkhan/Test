-- Name reports from the REPORT button (leaderboard and Quick Match opponents).
-- No accounts: only the reported nickname, a reason string, the source and the time.
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  reason TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_created ON reports (created_at);

-- Per-IP report rate limit (one report per 10 s per IP).
CREATE TABLE IF NOT EXISTS report_rate_limits (ip TEXT PRIMARY KEY, last_at INTEGER NOT NULL);
