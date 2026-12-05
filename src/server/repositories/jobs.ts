import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { JobStatus, JobType } from "@/generated/prisma/enums";

import { type Db, resolveDb } from "./db";

/*
 * Background jobs. Two kinds of functions live here:
 *
 * - SYSTEM functions (marked so) work across all workspaces. Only the tick
 *   (src/server/services/jobs) calls them: it claims due jobs, records their
 *   results and queues new ones. They return or take ids together with the
 *   workspace id each job belongs to, and every job then runs inside that
 *   workspace. An optional `workspaceIds` scope lets tests stay inside their
 *   own data.
 * - Workspace functions take a `workspaceId` like every other repository
 *   (Settings > System).
 */

export interface NewJob {
  workspaceId: string;
  type: JobType;
  payload: Record<string, string>;
  dedupeKey: string;
  runAfter?: Date;
  maxAttempts?: number;
}

/**
 * SYSTEM: queues jobs; one whose dedupeKey already exists is skipped, so
 * queueing the same work twice is a no-op. Returns how many were added.
 * `now` (the app's clock) is the default runAfter: the claim compares
 * against the app's clock too, so a database clock that runs ahead can't
 * make new jobs look not yet due.
 */
export async function enqueueJobs(
  jobs: NewJob[],
  now: Date,
  db?: Db,
): Promise<number> {
  if (jobs.length === 0) return 0;
  const { count } = await resolveDb(db).job.createMany({
    data: jobs.map((job) => ({
      workspaceId: job.workspaceId,
      type: job.type,
      payload: job.payload,
      dedupeKey: job.dedupeKey,
      runAfter: job.runAfter ?? now,
      ...(job.maxAttempts ? { maxAttempts: job.maxAttempts } : {}),
    })),
    skipDuplicates: true,
  });
  return count;
}

/**
 * SYSTEM: queues publish jobs for due deliveries. Like enqueueJobs, except
 * that a FINISHED job with the same key (same delivery and send time) is
 * queued again: the delivery is pending and due, so it still needs sending
 * (e.g. it was moved back to a time it failed at). Sending twice is still
 * impossible: the job claims the delivery before calling the network.
 */
export async function enqueuePublishJobs(
  jobs: NewJob[],
  now: Date,
  db?: Db,
): Promise<number> {
  if (jobs.length === 0) return 0;
  const rows = jobs.map(
    (job) =>
      Prisma.sql`(gen_random_uuid(), ${job.workspaceId}::uuid, 'PUBLISH_DELIVERY'::"JobType", ${JSON.stringify(job.payload)}::jsonb, ${job.dedupeKey}, ${now}, ${now})`,
  );
  const result = await resolveDb(db).$executeRaw`
    INSERT INTO "jobs" ("id", "workspaceId", "type", "payload", "dedupeKey", "runAfter", "updatedAt")
    VALUES ${Prisma.join(rows)}
    ON CONFLICT ("dedupeKey") DO UPDATE
      SET "status" = 'QUEUED', "attempts" = 0, "runAfter" = EXCLUDED."runAfter",
          "lockedAt" = NULL, "lastError" = NULL, "finishedAt" = NULL,
          "updatedAt" = EXCLUDED."updatedAt"
      WHERE "jobs"."status" IN ('SUCCEEDED', 'FAILED')`;
  return result;
}

export interface ClaimedJob {
  id: string;
  workspaceId: string;
  type: JobType;
  payload: unknown;
  attempts: number;
  maxAttempts: number;
}

/**
 * SYSTEM: claims up to `limit` jobs to run now, oldest first: QUEUED ones
 * whose runAfter has come, and RUNNING ones locked before `staleBefore`
 * (their run was interrupted). FOR UPDATE SKIP LOCKED makes concurrent
 * ticks take different jobs, never the same one; the claim marks them
 * RUNNING, stamps lockedAt and counts the attempt in the same statement.
 */
export async function claimJobs(
  now: Date,
  options: { limit: number; staleBefore: Date; workspaceIds?: string[] },
  db?: Db,
): Promise<ClaimedJob[]> {
  const scope = options.workspaceIds
    ? Prisma.sql`AND "workspaceId" = ANY(${options.workspaceIds}::uuid[])`
    : Prisma.empty;
  return resolveDb(db).$queryRaw<ClaimedJob[]>`
    WITH picked AS (
      SELECT "id" FROM "jobs"
       WHERE (("status" = 'QUEUED' AND "runAfter" <= ${now})
          OR ("status" = 'RUNNING' AND "lockedAt" < ${options.staleBefore}))
         ${scope}
       ORDER BY "runAfter" ASC, "id" ASC
       LIMIT ${options.limit}
       FOR UPDATE SKIP LOCKED
    )
    UPDATE "jobs" AS j
       SET "status" = 'RUNNING', "lockedAt" = ${now},
           "attempts" = j."attempts" + 1, "updatedAt" = ${now}
      FROM picked
     WHERE j."id" = picked."id"
    RETURNING j."id", j."workspaceId", j."type", j."payload",
              j."attempts", j."maxAttempts"`;
}

/**
 * SYSTEM: records a run's result. Only applies while the job is still
 * RUNNING under the same lock, so a run that was presumed dead (and
 * claimed again) can't overwrite the newer run's result.
 */
export async function finishJob(
  jobId: string,
  lockedAt: Date,
  result:
    | { status: "SUCCEEDED"; note?: string | null }
    | { status: "FAILED"; error: string }
    | {
        status: "QUEUED";
        runAfter: Date;
        error: string;
        countAttempt: boolean;
      },
  now: Date,
  db?: Db,
): Promise<boolean> {
  const where = { id: jobId, status: "RUNNING" as const, lockedAt };
  const data =
    result.status === "QUEUED"
      ? {
          status: "QUEUED" as const,
          runAfter: result.runAfter,
          lockedAt: null,
          lastError: result.error.slice(0, 2000),
          // A rate-limit wait isn't a failed attempt.
          ...(result.countAttempt ? {} : { attempts: { decrement: 1 } }),
        }
      : result.status === "FAILED"
        ? {
            status: "FAILED" as const,
            lockedAt: null,
            lastError: result.error.slice(0, 2000),
            finishedAt: now,
          }
        : {
            status: "SUCCEEDED" as const,
            lockedAt: null,
            lastError: result.note?.slice(0, 2000) ?? null,
            finishedAt: now,
          };
  const { count } = await resolveDb(db).job.updateMany({ where, data });
  return count === 1;
}

/** SYSTEM: deletes finished jobs older than the given times. */
export async function deleteOldJobs(
  before: { succeeded: Date; failed: Date },
  db?: Db,
) {
  const { count } = await resolveDb(db).job.deleteMany({
    where: {
      OR: [
        { status: "SUCCEEDED", finishedAt: { lt: before.succeeded } },
        { status: "FAILED", finishedAt: { lt: before.failed } },
      ],
    },
  });
  return count;
}

/**
 * SYSTEM: profiles the tick may queue sync and refresh jobs for: CONNECTED
 * ones, with what's needed to pick jobs (no tokens).
 */
export async function listProfilesForJobs(
  options: { workspaceIds?: string[] } = {},
  db?: Db,
) {
  return resolveDb(db).socialProfile.findMany({
    where: {
      connectionStatus: "CONNECTED",
      ...(options.workspaceIds
        ? { workspaceId: { in: options.workspaceIds } }
        : {}),
    },
    select: {
      id: true,
      workspaceId: true,
      networkType: true,
      providerKey: true,
      tokenExpiresAt: true,
      refreshTokenEncrypted: true,
    },
  });
}

/** SYSTEM: workspace ids, for the daily per-workspace CLEANUP job. */
export async function listWorkspaceIdsForJobs(
  options: { workspaceIds?: string[] } = {},
  db?: Db,
) {
  const rows = await resolveDb(db).workspace.findMany({
    where: options.workspaceIds ? { id: { in: options.workspaceIds } } : {},
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

// ---------------------------------------------------------------------------
// Workspace functions (Settings > System)
// ---------------------------------------------------------------------------

const jobListSelect = {
  id: true,
  type: true,
  payload: true,
  status: true,
  attempts: true,
  maxAttempts: true,
  runAfter: true,
  lockedAt: true,
  lastError: true,
  finishedAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** Newest first; `before` pages back by (updatedAt, id). */
export async function listJobs(
  workspaceId: string,
  options: {
    take: number;
    status?: JobStatus;
    before?: { updatedAt: Date; id: string } | null;
  },
  db?: Db,
) {
  const { before } = options;
  return resolveDb(db).job.findMany({
    where: {
      workspaceId,
      ...(options.status ? { status: options.status } : {}),
      ...(before
        ? {
            OR: [
              { updatedAt: { lt: before.updatedAt } },
              { updatedAt: before.updatedAt, id: { lt: before.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: options.take,
    select: jobListSelect,
  });
}

/** Jobs per status updated since `since`. */
export async function countJobsByStatus(
  workspaceId: string,
  since: Date,
  db?: Db,
): Promise<Record<JobStatus, number>> {
  const rows = await resolveDb(db).job.groupBy({
    by: ["status"],
    where: { workspaceId, updatedAt: { gte: since } },
    _count: { _all: true },
  });
  const counts: Record<JobStatus, number> = {
    QUEUED: 0,
    RUNNING: 0,
    SUCCEEDED: 0,
    FAILED: 0,
  };
  for (const row of rows) counts[row.status] = row._count._all;
  return counts;
}

/** When a job of this workspace last finished, or null. */
export async function findLastFinishedAt(workspaceId: string, db?: Db) {
  const row = await resolveDb(db).job.findFirst({
    where: { workspaceId, finishedAt: { not: null } },
    orderBy: { finishedAt: "desc" },
    select: { finishedAt: true },
  });
  return row?.finishedAt ?? null;
}

export async function findJob(workspaceId: string, jobId: string, db?: Db) {
  return resolveDb(db).job.findFirst({
    where: { workspaceId, id: jobId },
    select: jobListSelect,
  });
}

/** FAILED → QUEUED to run now, with a fresh set of attempts. */
export async function requeueFailedJob(
  workspaceId: string,
  jobId: string,
  now: Date,
  db?: Db,
): Promise<boolean> {
  const { count } = await resolveDb(db).job.updateMany({
    where: { workspaceId, id: jobId, status: "FAILED" },
    data: {
      status: "QUEUED",
      attempts: 0,
      runAfter: now,
      lockedAt: null,
      lastError: null,
      finishedAt: null,
    },
  });
  return count === 1;
}
