import "server-only";

import type { JobType } from "@/generated/prisma/enums";
import { JOB_SCHEDULE, type JobPayload } from "@/lib/jobs/jobs";
import { lastCompleteDay } from "@/lib/metrics/time-zones";
import { ProviderError } from "@/providers/errors";
import { getProvider } from "@/providers/registry";
import { encryptSecret } from "@/server/crypto/encryption";
import { getServerEnv } from "@/server/env";
import {
  failPendingDelivery,
  findDeliveryToPublish,
} from "@/server/repositories/deliveries";
import { deleteDeadInvitations } from "@/server/repositories/invitations";
import { findOrphanedObjects } from "@/server/repositories/media";
import { findPostContentForDelivery } from "@/server/repositories/publishing";
import {
  findProfileForProvider,
  markProfileNeedsReauth,
  type ProfileForProvider,
  updateProfileCredentials,
} from "@/server/repositories/social-profiles";

import { collectTopic } from "../listening/collect";
import type { BackgroundMediaStorage } from "../media/admin-storage";
import { providerFor, tokenContext } from "../profiles/provider-context";
import {
  type BeforeProviderCall,
  syncMessages,
  syncPostMetrics,
  syncProfileMetrics,
} from "../profiles/sync";
import { noMediaReader, publishDelivery } from "../publishing/publish-delivery";
import { PermanentJobError, RetryJobError } from "./errors";
import { takeProviderTokens } from "./rate-limit";

export interface JobContext {
  workspaceId: string;
  now: Date;
  /** Reads and deletes media without a user session; null without a secret key. */
  media: BackgroundMediaStorage | null;
}

export interface JobHandler<T extends JobType> {
  /** Does the work. Returns a short note for Settings > System, or null. */
  run(payload: JobPayload<T>, ctx: JobContext): Promise<string | null>;
  /** Called once when the job is FAILED for good (last attempt, or permanent). */
  onGiveUp?(
    payload: JobPayload<T>,
    ctx: JobContext,
    error: string,
  ): Promise<void>;
}

const DAY_MS = 86_400_000;

function day(date: Date) {
  return date.toISOString().slice(0, 10);
}

/** A profile the job can call its provider for, or a note saying why not. */
async function connectedProfile(
  ctx: JobContext,
  profileId: string,
): Promise<{ profile: ProfileForProvider } | { profile: null; note: string }> {
  const profile = await findProfileForProvider(ctx.workspaceId, profileId);
  if (!profile) return { profile: null, note: "The profile no longer exists." };
  if (profile.connectionStatus !== "CONNECTED") {
    return { profile: null, note: "The profile isn't connected; skipped." };
  }
  return { profile };
}

/** Rate limits of the profile's provider, taken before each call. */
function limiter(profile: ProfileForProvider, now: Date): BeforeProviderCall {
  const provider = getProvider(profile.providerKey, profile.networkType);
  return (cost) =>
    takeProviderTokens({
      provider,
      network: profile.networkType,
      profileId: profile.id,
      cost,
      now,
    });
}

/**
 * Reads (syncs) are safe to repeat: a provider error is retried unless the
 * adapter says it can't help (ProviderError with retryable false).
 */
async function asReadJob<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ProviderError) {
      if (!error.retryable) throw new PermanentJobError(error.message);
      throw new RetryJobError(error.message, error.retryAfterMs);
    }
    throw error;
  }
}

const publishDeliveryHandler: JobHandler<"PUBLISH_DELIVERY"> = {
  async run({ deliveryId }, ctx) {
    const delivery = await findDeliveryToPublish(ctx.workspaceId, deliveryId);
    if (!delivery) return "The post was deleted; nothing to send.";
    if (delivery.deliveryStatus !== "PENDING") {
      return `Already ${delivery.deliveryStatus.toLowerCase()}; not sent again.`;
    }
    if (delivery.scheduledTime > ctx.now) {
      return "Moved to a later time; it will be queued again then.";
    }

    // Rate limits first, before the delivery is claimed: one call to
    // publish plus one per file uploaded.
    const profile = await findProfileForProvider(
      ctx.workspaceId,
      delivery.profileId,
    );
    if (profile?.connectionStatus === "CONNECTED") {
      const post = await findPostContentForDelivery(
        ctx.workspaceId,
        delivery.publishingPostId,
      );
      await limiter(profile, ctx.now)(1 + (post?.media.length ?? 0));
    }

    const media = ctx.media;
    const outcome = await publishDelivery(
      ctx.workspaceId,
      deliveryId,
      media ? (path) => media.read(ctx.workspaceId, path) : noMediaReader,
      ctx.now,
    );
    switch (outcome.status) {
      case "PUBLISHED":
        return null;
      case "SKIPPED":
        return outcome.reason;
      case "RETRY":
        throw new RetryJobError(outcome.error, outcome.retryAfterMs);
      case "FAILED":
        // The delivery is FAILED with the reason; trying again could post
        // twice, so only a person can retry (Settings > System).
        throw new PermanentJobError(outcome.error);
    }
  },
  async onGiveUp({ deliveryId }, ctx, error) {
    // After the last retry the delivery is still PENDING: it failed.
    await failPendingDelivery(ctx.workspaceId, deliveryId, error);
  },
};

const syncMessagesHandler: JobHandler<"SYNC_MESSAGES"> = {
  async run({ profileId }, ctx) {
    const found = await connectedProfile(ctx, profileId);
    if (!found.profile) return found.note;
    const { profile } = found;
    const since = profile.lastSyncedAt
      ? new Date(
          profile.lastSyncedAt.getTime() - JOB_SCHEDULE.messagesOverlapMs,
        )
      : new Date(ctx.now.getTime() - JOB_SCHEDULE.firstSyncDays * DAY_MS);
    const count = await asReadJob(() =>
      syncMessages(ctx.workspaceId, profile.id, {
        since,
        now: ctx.now,
        beforeCall: limiter(profile, ctx.now),
      }),
    );
    return `${count ?? 0} new message${count === 1 ? "" : "s"}.`;
  },
};

const syncProfileMetricsHandler: JobHandler<"SYNC_PROFILE_METRICS"> = {
  async run({ profileId }, ctx) {
    const found = await connectedProfile(ctx, profileId);
    if (!found.profile) return found.note;
    const { profile } = found;
    // The last few complete days (yesterday back, in the network's own
    // time zone per the doc's Profile Time Zone table), so late figures land.
    const end = lastCompleteDay(profile.networkType, ctx.now);
    const start = new Date(
      Date.parse(`${end}T00:00:00Z`) -
        (JOB_SCHEDULE.profileMetricsDays - 1) * DAY_MS,
    );
    const days = await asReadJob(() =>
      syncProfileMetrics(ctx.workspaceId, profile.id, {
        range: { start: day(start), end },
        beforeCall: limiter(profile, ctx.now),
      }),
    );
    return `${days ?? 0} day${days === 1 ? "" : "s"} of metrics.`;
  },
};

const syncPostMetricsHandler: JobHandler<"SYNC_POST_METRICS"> = {
  async run({ profileId }, ctx) {
    const found = await connectedProfile(ctx, profileId);
    if (!found.profile) return found.note;
    const { profile } = found;
    const count = await asReadJob(() =>
      syncPostMetrics(ctx.workspaceId, profile.id, {
        since: new Date(
          ctx.now.getTime() - JOB_SCHEDULE.postMetricsWindowDays * DAY_MS,
        ),
        now: ctx.now,
        beforeCall: limiter(profile, ctx.now),
      }),
    );
    return `Metrics for ${count ?? 0} post${count === 1 ? "" : "s"}.`;
  },
};

const refreshCredentialsHandler: JobHandler<"REFRESH_CREDENTIALS"> = {
  async run({ profileId }, ctx) {
    const found = await connectedProfile(ctx, profileId);
    if (!found.profile) return found.note;
    const { profile } = found;
    const { provider, context } = providerFor(profile);
    if (!provider.capabilities(profile.networkType).refreshCredentials) {
      return "This network doesn't refresh sign-ins.";
    }
    if (!profile.refreshTokenEncrypted) return "No refresh token stored.";
    await limiter(profile, ctx.now)(1);
    const credentials = await asReadJob(() =>
      provider.refreshCredentials(context),
    );
    if (!credentials) return "The provider returned nothing to store.";
    await updateProfileCredentials(ctx.workspaceId, profile.id, {
      accessTokenEncrypted: encryptSecret(
        credentials.accessToken,
        tokenContext(profile.id, "access"),
      ),
      refreshTokenEncrypted: credentials.refreshToken
        ? encryptSecret(
            credentials.refreshToken,
            tokenContext(profile.id, "refresh"),
          )
        : profile.refreshTokenEncrypted,
      tokenExpiresAt: credentials.expiresAt ?? null,
    });
    return "Sign-in refreshed.";
  },
  async onGiveUp({ profileId }, ctx) {
    // Without a working token nothing else can run: ask for a reconnect.
    await markProfileNeedsReauth(ctx.workspaceId, profileId);
  },
};

/** Files deleted per CLEANUP run (the next day's run takes the rest). */
const ORPHANS_PER_RUN = 200;

const cleanupHandler: JobHandler<"CLEANUP"> = {
  async run(_payload, ctx) {
    const invitations = await deleteDeadInvitations(ctx.workspaceId, ctx.now);
    const notes = [
      `${invitations} expired or revoked invitation${invitations === 1 ? "" : "s"} deleted.`,
    ];
    if (ctx.media) {
      const orphans = await findOrphanedObjects(
        ctx.workspaceId,
        getServerEnv().SUPABASE_STORAGE_BUCKET,
        new Date(ctx.now.getTime() - JOB_SCHEDULE.orphanedMediaAfterMs),
        ORPHANS_PER_RUN,
      );
      await ctx.media.remove(ctx.workspaceId, orphans);
      notes.push(
        `${orphans.length} orphaned upload${orphans.length === 1 ? "" : "s"} deleted.`,
      );
    } else {
      notes.push(
        "Orphaned uploads not checked: SUPABASE_SECRET_KEY isn't set.",
      );
    }
    return notes.join(" ");
  },
};

const collectListeningHandler: JobHandler<"COLLECT_LISTENING"> = {
  async run({ topicId }, ctx) {
    const result = await collectTopic(ctx.workspaceId, topicId, ctx.now);
    if (!result) return "The topic no longer exists.";
    return `${result.stored} new message${result.stored === 1 ? "" : "s"} stored.`;
  },
};

export const JOB_HANDLERS: { [T in JobType]: JobHandler<T> } = {
  PUBLISH_DELIVERY: publishDeliveryHandler,
  SYNC_MESSAGES: syncMessagesHandler,
  SYNC_PROFILE_METRICS: syncProfileMetricsHandler,
  SYNC_POST_METRICS: syncPostMetricsHandler,
  REFRESH_CREDENTIALS: refreshCredentialsHandler,
  CLEANUP: cleanupHandler,
  COLLECT_LISTENING: collectListeningHandler,
};
