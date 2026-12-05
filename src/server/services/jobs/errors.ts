import "server-only";

/*
 * How a job handler tells the runner what to do with a failed run. Any
 * other error thrown is treated as temporary: retried with backoff until
 * the job's maxAttempts.
 */

/** Don't retry: the job is FAILED at once. */
export class PermanentJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentJobError";
  }
}

/** Retry with backoff (at least `retryAfterMs`, when given). */
export class RetryJobError extends Error {
  readonly retryAfterMs: number | null;
  constructor(message: string, retryAfterMs: number | null = null) {
    super(message);
    this.name = "RetryJobError";
    this.retryAfterMs = retryAfterMs;
  }
}

/**
 * A provider's rate limit is used up: run again after `waitMs`. Not counted
 * as an attempt.
 */
export class RateLimitedError extends Error {
  readonly waitMs: number;
  constructor(waitMs: number, bucket: string) {
    super(`Waiting for the rate limit (${bucket}).`);
    this.name = "RateLimitedError";
    this.waitMs = waitMs;
  }
}
