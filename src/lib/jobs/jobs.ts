/**
 * Job types, their schedules and their de-duplication keys. Safe for client
 * and server (labels are shown on Settings > System).
 */
import { z } from "zod";

import type { JobStatus, JobType } from "@/generated/prisma/enums";

export const JOB_TYPES = [
  "PUBLISH_DELIVERY",
  "SYNC_MESSAGES",
  "SYNC_PROFILE_METRICS",
  "SYNC_POST_METRICS",
  "REFRESH_CREDENTIALS",
  "CLEANUP",
  "COLLECT_LISTENING",
] as const satisfies readonly JobType[];

export const JOB_STATUSES = [
  "QUEUED",
  "RUNNING",
  "SUCCEEDED",
  "FAILED",
] as const satisfies readonly JobStatus[];

export const JOB_TYPE_LABELS: Record<JobType, string> = {
  PUBLISH_DELIVERY: "Publish a post",
  SYNC_MESSAGES: "Sync messages",
  SYNC_PROFILE_METRICS: "Sync profile metrics",
  SYNC_POST_METRICS: "Sync post metrics",
  REFRESH_CREDENTIALS: "Refresh sign-in",
  CLEANUP: "Clean up",
  COLLECT_LISTENING: "Collect listening messages",
};

export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  QUEUED: "Queued",
  RUNNING: "Running",
  SUCCEEDED: "Succeeded",
  FAILED: "Failed",
};

/** Runs a job gets before it is FAILED. */
export const DEFAULT_MAX_ATTEMPTS = 5;

/**
 * How often each recurring job is queued. These are the app's own choices
 * (not network limits): change them here.
 */
export const JOB_SCHEDULE = {
  /** New messages for each connected profile. */
  syncMessagesEveryMs: 15 * 60_000,
  /** Each message sync looks back this far before the last sync (guids dedupe). */
  messagesOverlapMs: 60 * 60_000,
  /** A profile's first sync fetches this many days back. */
  firstSyncDays: 30,
  /** Lifetime metrics of the profile's recent posts. */
  syncPostMetricsEveryMs: 6 * 60 * 60_000,
  /** Posts whose lifetime metrics are refreshed: sent in the last N days. */
  postMetricsWindowDays: 30,
  /** Daily profile metrics: once per UTC day, for the last N complete days. */
  profileMetricsDays: 3,
  /** Refresh tokens that expire within this window. */
  refreshBeforeExpiryMs: 24 * 60 * 60_000,
  /** Files in the bucket without a library entry, older than this, are deleted. */
  orphanedMediaAfterMs: 24 * 60 * 60_000,
  /** Finished jobs are deleted after this long. */
  keepSucceededJobsMs: 7 * 24 * 60 * 60_000,
  keepFailedJobsMs: 30 * 24 * 60 * 60_000,
  /** A delivery left PUBLISHING this long was interrupted mid-send. */
  stuckPublishingMs: 10 * 60_000,
  /** New messages for each listening topic from the listening source. */
  collectListeningEveryMs: 60 * 60_000,
} as const;

/** The tick's work budget: claims stop after this, well inside maxDuration. */
export const TICK_BUDGET_MS = 45_000;
/** A RUNNING job locked longer than this was interrupted; it is claimed again. */
export const JOB_LOCK_TIMEOUT_MS = 5 * 60_000;
/** Jobs claimed per round. */
export const JOB_BATCH_SIZE = 10;

const id = z.uuid();
export const JOB_PAYLOAD_SCHEMAS = {
  PUBLISH_DELIVERY: z.object({ deliveryId: id }),
  SYNC_MESSAGES: z.object({ profileId: id }),
  SYNC_PROFILE_METRICS: z.object({ profileId: id }),
  SYNC_POST_METRICS: z.object({ profileId: id }),
  REFRESH_CREDENTIALS: z.object({ profileId: id }),
  CLEANUP: z.object({}),
  COLLECT_LISTENING: z.object({ topicId: id }),
} satisfies Record<JobType, z.ZodType>;

export type JobPayload<T extends JobType> = z.infer<
  (typeof JOB_PAYLOAD_SCHEMAS)[T]
>;

/** The start of the period `now` falls in, as a sortable key. */
function period(now: Date, everyMs: number) {
  return new Date(Math.floor(now.getTime() / everyMs) * everyMs).toISOString();
}

/**
 * De-duplication keys. A key is unique in the jobs table, so queueing the
 * same work twice is a no-op: once per delivery and send time, once per
 * profile and period, once per workspace and day.
 */
export const jobKeys = {
  publish: (deliveryId: string, scheduledTime: Date) =>
    `publish:${deliveryId}:${scheduledTime.toISOString()}`,
  syncMessages: (profileId: string, now: Date) =>
    `sync-messages:${profileId}:${period(now, JOB_SCHEDULE.syncMessagesEveryMs)}`,
  syncProfileMetrics: (profileId: string, now: Date) =>
    `sync-profile-metrics:${profileId}:${now.toISOString().slice(0, 10)}`,
  syncPostMetrics: (profileId: string, now: Date) =>
    `sync-post-metrics:${profileId}:${period(now, JOB_SCHEDULE.syncPostMetricsEveryMs)}`,
  refreshCredentials: (profileId: string, tokenExpiresAt: Date) =>
    `refresh:${profileId}:${tokenExpiresAt.toISOString()}`,
  cleanup: (workspaceId: string, now: Date) =>
    `cleanup:${workspaceId}:${now.toISOString().slice(0, 10)}`,
  collectListening: (topicId: string, now: Date) =>
    `collect-listening:${topicId}:${period(now, JOB_SCHEDULE.collectListeningEveryMs)}`,
};
