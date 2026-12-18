/** PASS I: in-memory recent run summaries for Stats. No storage key, no save shape change. */
export interface RecentRunSummary {
  level: number;
  score: number;
  best: number;
}

const MAX_RECENT_RUNS = 10;
const recent: RecentRunSummary[] = [];

export function recordRecentRun(entry: RecentRunSummary): void {
  recent.unshift({
    level: Math.max(1, Math.floor(Number.isFinite(entry.level) ? entry.level : 1)),
    score: Math.max(0, Math.floor(Number.isFinite(entry.score) ? entry.score : 0)),
    best: Math.max(0, Math.floor(Number.isFinite(entry.best) ? entry.best : 0)),
  });
  if (recent.length > MAX_RECENT_RUNS) recent.length = MAX_RECENT_RUNS;
}

export function getRecentRuns(): readonly RecentRunSummary[] {
  return recent;
}

export function clearRecentRuns(): void {
  recent.length = 0;
}
