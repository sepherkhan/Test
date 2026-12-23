-- Fixed-window D1 rate limit counters shared across Worker isolates.
-- Migration 0008_rate_limit.sql created this table earlier. This file repeats the
-- same idempotent CREATE ... IF NOT EXISTS under migration number 0010, so it is
-- safe to apply on a database that already has the table.
-- hosting/worker.js ensureSchema also creates the table on the first API request.

CREATE TABLE IF NOT EXISTS rate_limit_counters (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_counters_window
  ON rate_limit_counters (window_start);
