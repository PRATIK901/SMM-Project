import "server-only";

import { JOB_SCHEDULE, jobKeys } from "@/lib/jobs/jobs";
import { getProvider } from "@/providers/registry";
import type { Capabilities } from "@/providers/types";
import { failInterruptedDeliveries } from "@/server/repositories/deliveries";
import {
  deleteOldJobs,
  enqueueJobs,
  enqueuePublishJobs,
  listProfilesForJobs,
  listWorkspaceIdsForJobs,
  type NewJob,
} from "@/server/repositories/jobs";
import { listTopicsForJobs } from "@/server/repositories/listening";
import { findDueDeliveries } from "@/server/repositories/publishing";

/** Due deliveries queued per tick (the rest are queued on the next ones). */
const PUBLISH_BATCH = 500;

export interface ScheduleSummary {
  publish: number;
  recurring: number;
  interrupted: number;
  deletedJobs: number;
}

/**
 * The tick's first step: queues the work that is due, then tidies up.
 * - PUBLISH_DELIVERY for every due delivery (pending, non-draft, send time
 *   reached).
 * - For each CONNECTED profile, by what its provider supports:
 *   SYNC_MESSAGES every 15 minutes, SYNC_PROFILE_METRICS daily,
 *   SYNC_POST_METRICS every 6 hours, REFRESH_CREDENTIALS when its token
 *   expires within a day.
 * - CLEANUP once a day per workspace.
 * - COLLECT_LISTENING every hour per listening topic.
 * - Deliveries stuck in PUBLISHING (the server stopped mid-send) become
 *   FAILED; old finished jobs are deleted.
 * De-duplication keys make running this every minute (or twice) harmless.
 */
export async function scheduleJobs(
  now: Date,
  options: { workspaceIds?: string[] } = {},
): Promise<ScheduleSummary> {
  const scope = { workspaceIds: options.workspaceIds };

  const due = await findDueDeliveries(now, { take: PUBLISH_BATCH, ...scope });
  const publish = await enqueuePublishJobs(
    due.map((d) => ({
      workspaceId: d.workspaceId,
      type: "PUBLISH_DELIVERY",
      payload: { deliveryId: d.id },
      dedupeKey: jobKeys.publish(d.id, d.scheduledTime),
    })),
    now,
  );

  const jobs: NewJob[] = [];
  for (const profile of await listProfilesForJobs(scope)) {
    let capabilities: Capabilities;
    try {
      capabilities = getProvider(
        profile.providerKey,
        profile.networkType,
      ).capabilities(profile.networkType);
    } catch {
      continue; // No adapter for this profile any more.
    }
    const base = {
      workspaceId: profile.workspaceId,
      payload: { profileId: profile.id },
    };
    if (capabilities.fetchMessages) {
      jobs.push({
        ...base,
        type: "SYNC_MESSAGES",
        dedupeKey: jobKeys.syncMessages(profile.id, now),
      });
    }
    if (capabilities.fetchProfileMetrics) {
      jobs.push({
        ...base,
        type: "SYNC_PROFILE_METRICS",
        dedupeKey: jobKeys.syncProfileMetrics(profile.id, now),
      });
    }
    if (capabilities.fetchPostMetrics) {
      jobs.push({
        ...base,
        type: "SYNC_POST_METRICS",
        dedupeKey: jobKeys.syncPostMetrics(profile.id, now),
      });
    }
    if (
      capabilities.refreshCredentials &&
      profile.refreshTokenEncrypted &&
      profile.tokenExpiresAt &&
      profile.tokenExpiresAt.getTime() - now.getTime() <
        JOB_SCHEDULE.refreshBeforeExpiryMs
    ) {
      jobs.push({
        ...base,
        type: "REFRESH_CREDENTIALS",
        dedupeKey: jobKeys.refreshCredentials(
          profile.id,
          profile.tokenExpiresAt,
        ),
      });
    }
  }
  for (const workspaceId of await listWorkspaceIdsForJobs(scope)) {
    jobs.push({
      workspaceId,
      type: "CLEANUP",
      payload: {},
      dedupeKey: jobKeys.cleanup(workspaceId, now),
    });
  }
  for (const topic of await listTopicsForJobs(scope)) {
    jobs.push({
      workspaceId: topic.workspaceId,
      type: "COLLECT_LISTENING",
      payload: { topicId: topic.id },
      dedupeKey: jobKeys.collectListening(topic.id, now),
    });
  }
  const recurring = await enqueueJobs(jobs, now);

  const interrupted = await failInterruptedDeliveries(
    new Date(now.getTime() - JOB_SCHEDULE.stuckPublishingMs),
  );
  const deletedJobs = await deleteOldJobs({
    succeeded: new Date(now.getTime() - JOB_SCHEDULE.keepSucceededJobsMs),
    failed: new Date(now.getTime() - JOB_SCHEDULE.keepFailedJobsMs),
  });
  return { publish, recurring, interrupted, deletedJobs };
}
