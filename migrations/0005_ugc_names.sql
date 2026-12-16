-- UGC names: daily counts of leaderboard name reports. No IP or device id is stored.
CREATE TABLE IF NOT EXISTS leaderboard_reports (
  name TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (name, day)
);
