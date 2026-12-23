-- Fixed-window D1 rate limit counters shared across Worker isolates.
-- Written to the migrations folder only; do not apply it to production from this branch.

CREATE TABLE IF NOT EXISTS rate_limit_counters (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_counters_window
  ON rate_limit_counters (window_start);
