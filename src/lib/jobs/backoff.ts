/**
 * Exponential backoff for failed jobs: 30 s, 1 min, 2 min, 4 min … up to
 * 1 hour, with up to 20% random jitter added so jobs that failed together
 * don't all come back in the same minute.
 */
export const BACKOFF_BASE_MS = 30_000;
export const BACKOFF_MAX_MS = 60 * 60_000;
export const BACKOFF_JITTER = 0.2;

/**
 * Wait before the next try, after `attempts` runs have failed (1 = the
 * first run failed). `random` is injectable for tests (0 = no jitter).
 */
export function backoffDelayMs(
  attempts: number,
  random: () => number = Math.random,
): number {
  const exponent = Math.max(0, attempts - 1);
  const base = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** exponent);
  return Math.round(base * (1 + BACKOFF_JITTER * random()));
}

/** What happens to a job whose run threw. */
export function afterFailure(
  attempts: number,
  maxAttempts: number,
  now: Date,
  random: () => number = Math.random,
): { status: "QUEUED"; runAfter: Date } | { status: "FAILED" } {
  if (attempts >= maxAttempts) return { status: "FAILED" };
  return {
    status: "QUEUED",
    runAfter: new Date(now.getTime() + backoffDelayMs(attempts, random)),
  };
}
