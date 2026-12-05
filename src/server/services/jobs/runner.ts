import "server-only";

import type { JobType } from "@/generated/prisma/enums";
import { afterFailure } from "@/lib/jobs/backoff";
import {
  JOB_BATCH_SIZE,
  JOB_LOCK_TIMEOUT_MS,
  JOB_PAYLOAD_SCHEMAS,
  TICK_BUDGET_MS,
} from "@/lib/jobs/jobs";
import {
  type ClaimedJob,
  claimJobs,
  finishJob,
} from "@/server/repositories/jobs";

import {
  type BackgroundMediaStorage,
  backgroundMediaStorage,
} from "../media/admin-storage";
import { PermanentJobError, RateLimitedError, RetryJobError } from "./errors";
import { JOB_HANDLERS, type JobContext, type JobHandler } from "./handlers";

export interface RunSummary {
  claimed: number;
  succeeded: number;
  retried: number;
  failed: number;
  waiting: number;
}

export interface RunOptions {
  /** Stop claiming new batches after this long. */
  budgetMs?: number;
  batchSize?: number;
  /** Clock, injectable for tests. */
  clock?: () => Date;
  /** Jitter source for backoff (tests pass () => 0). */
  random?: () => number;
  /** Only these workspaces' jobs (tests). */
  workspaceIds?: string[];
  handlers?: Partial<{ [T in JobType]: JobHandler<T> }>;
  media?: BackgroundMediaStorage | null;
}

function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Claims and runs due jobs in batches until none are left or the budget is
 * spent (the tick runs this after replying, inside the route's maxDuration).
 * Each job's result is recorded; failures come back later with backoff, or
 * are FAILED after maxAttempts or a permanent error.
 */
export async function runDueJobs(
  options: RunOptions = {},
): Promise<RunSummary> {
  const clock = options.clock ?? (() => new Date());
  const budgetMs = options.budgetMs ?? TICK_BUDGET_MS;
  const deadline = clock().getTime() + budgetMs;
  const media =
    options.media === undefined ? backgroundMediaStorage() : options.media;
  const summary: RunSummary = {
    claimed: 0,
    succeeded: 0,
    retried: 0,
    failed: 0,
    waiting: 0,
  };

  while (clock().getTime() < deadline) {
    const claimedAt = clock();
    const jobs = await claimJobs(claimedAt, {
      limit: options.batchSize ?? JOB_BATCH_SIZE,
      staleBefore: new Date(claimedAt.getTime() - JOB_LOCK_TIMEOUT_MS),
      workspaceIds: options.workspaceIds,
    });
    if (jobs.length === 0) break;
    summary.claimed += jobs.length;
    for (const job of jobs) {
      const result = await runJob(job, claimedAt, { ...options, clock, media });
      summary[result] += 1;
    }
  }
  return summary;
}

async function runJob(
  job: ClaimedJob,
  lockedAt: Date,
  options: RunOptions & {
    clock: () => Date;
    media: BackgroundMediaStorage | null;
  },
): Promise<keyof Omit<RunSummary, "claimed">> {
  const handler = (options.handlers?.[job.type] ??
    JOB_HANDLERS[job.type]) as JobHandler<JobType>;
  const ctx = (): JobContext => ({
    workspaceId: job.workspaceId,
    now: options.clock(),
    media: options.media,
  });
  const parsed = JOB_PAYLOAD_SCHEMAS[job.type].safeParse(job.payload);

  const giveUp = async (error: string) => {
    const now = options.clock();
    const finished = await finishJob(
      job.id,
      lockedAt,
      { status: "FAILED", error },
      now,
    );
    if (finished && parsed.success && handler.onGiveUp) {
      try {
        await handler.onGiveUp(parsed.data as never, ctx(), error);
      } catch (cleanupError) {
        console.error(`Job ${job.id}: onGiveUp failed`, cleanupError);
      }
    }
    return "failed" as const;
  };

  if (!parsed.success) return giveUp("The job's payload is invalid.");
  // Claimed again after being interrupted more times than allowed.
  if (job.attempts > job.maxAttempts) {
    return giveUp("Interrupted too many times.");
  }

  try {
    const note = await handler.run(parsed.data as never, ctx());
    await finishJob(
      job.id,
      lockedAt,
      { status: "SUCCEEDED", note },
      options.clock(),
    );
    return "succeeded";
  } catch (error) {
    const now = options.clock();
    if (error instanceof RateLimitedError) {
      await finishJob(
        job.id,
        lockedAt,
        {
          status: "QUEUED",
          runAfter: new Date(now.getTime() + error.waitMs),
          error: error.message,
          countAttempt: false,
        },
        now,
      );
      return "waiting";
    }
    if (error instanceof PermanentJobError) return giveUp(error.message);

    const next = afterFailure(
      job.attempts,
      job.maxAttempts,
      now,
      options.random,
    );
    if (next.status === "FAILED") return giveUp(message(error));
    const minimum =
      error instanceof RetryJobError && error.retryAfterMs
        ? now.getTime() + error.retryAfterMs
        : 0;
    await finishJob(
      job.id,
      lockedAt,
      {
        status: "QUEUED",
        runAfter: new Date(Math.max(next.runAfter.getTime(), minimum)),
        error: message(error),
        countAttempt: true,
      },
      now,
    );
    return "retried";
  }
}
