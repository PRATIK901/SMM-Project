import "server-only";

import { subDays } from "date-fns";

import type { PostType } from "@/generated/prisma/enums";
import { MESSAGE_HISTORY_LIMIT_DAYS, POST_TYPES } from "@/providers/networks";
import type { DateRange } from "@/providers/types";
import { lastCompleteDay } from "@/lib/metrics/time-zones";
import { getDb } from "@/server/db";
import {
  addPostMetricSnapshots,
  upsertProfileMetricsDaily,
} from "@/server/repositories/metrics";
import {
  listRecentProfilePosts,
  storeProviderMessages,
} from "@/server/repositories/messages";
import {
  findProfileForProvider,
  markProfileSynced,
  type ProfileForProvider,
} from "@/server/repositories/social-profiles";

import { linkSyncedReplies } from "../cases/core";
import { providerFor } from "./provider-context";

function day(date: Date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Called before each provider call with its cost in rate-limit tokens.
 * Background jobs pass one that waits for the provider's limits
 * (src/server/services/jobs/rate-limit.ts); it may throw to stop.
 */
export type BeforeProviderCall = (cost: number) => Promise<void>;

const noLimit: BeforeProviderCall = async () => undefined;

export interface SyncResult {
  messages: number;
  metricDays: number;
}

/** The profile, if it can be synced (it exists and isn't disconnected). */
async function syncableProfile(workspaceId: string, profileId: string) {
  const profile = await findProfileForProvider(workspaceId, profileId);
  if (!profile || profile.connectionStatus === "DISCONNECTED") return null;
  return profile;
}

/** `since`, but never further back than the network keeps messages. */
function clampToHistory(profile: ProfileForProvider, since: Date, now: Date) {
  const limitDays = MESSAGE_HISTORY_LIMIT_DAYS[profile.networkType];
  return limitDays && since < subDays(now, limitDays)
    ? subDays(now, limitDays)
    : since;
}

async function pullMessages(
  workspaceId: string,
  profile: ProfileForProvider,
  since: Date,
  now: Date,
  beforeCall: BeforeProviderCall,
) {
  const { provider, context } = providerFor(profile);
  if (!provider.capabilities(profile.networkType).fetchMessages) return [];
  await beforeCall(1);
  const messages = await provider.fetchMessages(
    context,
    clampToHistory(profile, since, now),
    now,
  );
  const stored = await storeProviderMessages(
    workspaceId,
    profile,
    messages,
    getDb(),
  );
  // Replies to messages in a case join that case (the doc's
  // case_message_direction: RECEIVED, or SENT for the profile's own).
  await getDb().$transaction(
    (tx) =>
      linkSyncedReplies(
        tx,
        workspaceId,
        stored.map((m) => ({
          id: m.id,
          parentMessageId: m.parentMessageId,
          createdTime: m.message.createdTime,
          sentByProfile: m.message.sentByProfile,
        })),
        now,
      ),
    { timeout: 20_000, maxWait: 10_000 },
  );
  return stored;
}

async function pullProfileMetrics(
  workspaceId: string,
  profile: ProfileForProvider,
  range: DateRange,
  beforeCall: BeforeProviderCall,
) {
  const { provider, context } = providerFor(profile);
  if (!provider.capabilities(profile.networkType).fetchProfileMetrics) return 0;
  if (range.start > range.end) return 0;
  await beforeCall(1);
  const days = await provider.fetchProfileMetrics(context, range);
  await upsertProfileMetricsDaily(workspaceId, profile.id, days, getDb());
  return days.length;
}

/** The doc's POST and AD types are the profile's own posts. */
export function isOwnPostType(postType: PostType) {
  return ["POST", "AD"].includes(POST_TYPES[postType].kind);
}

/** Adds a lifetime-metrics snapshot for each of the profile's own posts. */
async function pullPostMetrics(
  workspaceId: string,
  profile: ProfileForProvider,
  posts: { id: string; guid: string; postType: PostType; createdTime: Date }[],
  now: Date,
  beforeCall: BeforeProviderCall,
) {
  const { provider, context } = providerFor(profile);
  if (!provider.capabilities(profile.networkType).fetchPostMetrics) return 0;
  const own = posts.filter((p) => isOwnPostType(p.postType));
  if (own.length === 0) return 0;
  await beforeCall(1);
  const results = await provider.fetchPostMetrics(
    context,
    own.map(({ guid, postType, createdTime }) => ({
      guid,
      postType,
      createdTime,
    })),
  );
  const idByGuid = new Map(own.map((p) => [p.guid, p.id]));
  const snapshots = results
    .filter((r) => idByGuid.has(r.guid))
    .map((r) => ({ messageId: idByGuid.get(r.guid)!, metrics: r.metrics }));
  await addPostMetricSnapshots(workspaceId, snapshots, now, getDb());
  return snapshots.length;
}

/** SYNC_MESSAGES: messages created since `since`; marks the profile synced. */
export async function syncMessages(
  workspaceId: string,
  profileId: string,
  options: { since: Date; now: Date; beforeCall?: BeforeProviderCall },
): Promise<number | null> {
  const profile = await syncableProfile(workspaceId, profileId);
  if (!profile) return null;
  const stored = await pullMessages(
    workspaceId,
    profile,
    options.since,
    options.now,
    options.beforeCall ?? noLimit,
  );
  await markProfileSynced(workspaceId, profile.id, options.now);
  return stored.length;
}

/** SYNC_PROFILE_METRICS: daily metrics for complete days in the range. */
export async function syncProfileMetrics(
  workspaceId: string,
  profileId: string,
  options: { range: DateRange; beforeCall?: BeforeProviderCall },
): Promise<number | null> {
  const profile = await syncableProfile(workspaceId, profileId);
  if (!profile) return null;
  return pullProfileMetrics(
    workspaceId,
    profile,
    options.range,
    options.beforeCall ?? noLimit,
  );
}

/** SYNC_POST_METRICS: lifetime metrics of the profile's posts since `since`. */
export async function syncPostMetrics(
  workspaceId: string,
  profileId: string,
  options: { since: Date; now: Date; beforeCall?: BeforeProviderCall },
): Promise<number | null> {
  const profile = await syncableProfile(workspaceId, profileId);
  if (!profile) return null;
  const posts = await listRecentProfilePosts(
    workspaceId,
    profile.id,
    options.since,
  );
  return pullPostMetrics(
    workspaceId,
    profile,
    posts,
    options.now,
    options.beforeCall ?? noLimit,
  );
}

/**
 * Everything at once, for "Sync" and new demo profiles: messages created
 * since `since` (never further back than the network's history limit),
 * daily profile metrics for those days up to yesterday, and lifetime
 * metrics for the newly stored posts. Only calls what the provider's
 * capabilities allow. Disconnected profiles are skipped.
 */
export async function syncProfile(
  workspaceId: string,
  profileId: string,
  options: { since: Date; now?: Date },
): Promise<SyncResult> {
  const profile = await syncableProfile(workspaceId, profileId);
  if (!profile) return { messages: 0, metricDays: 0 };
  const now = options.now ?? new Date();
  const since = clampToHistory(profile, options.since, now);

  const stored = await pullMessages(workspaceId, profile, since, now, noLimit);
  // Metrics for complete days only: yesterday in the network's own time
  // zone (the doc's Profile Time Zone table) is the last one.
  const metricDays = await pullProfileMetrics(
    workspaceId,
    profile,
    { start: day(since), end: lastCompleteDay(profile.networkType, now) },
    noLimit,
  );
  await pullPostMetrics(
    workspaceId,
    profile,
    stored
      .filter(({ message }) => message.sentByProfile)
      .map(({ id, message }) => ({
        id,
        guid: message.guid,
        postType: message.postType,
        createdTime: message.createdTime,
      })),
    now,
    noLimit,
  );

  await markProfileSynced(workspaceId, profile.id, now);
  return { messages: stored.length, metricDays };
}
