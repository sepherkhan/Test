-- Steady field runs: marked on the score and shown with a static tag/filter.
-- The Worker also adds this column idempotently on first API request.

ALTER TABLE scores ADD COLUMN steady INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_scores_verified_steady_rank
  ON scores (verified, steady, score DESC, created_at ASC);
