import "server-only";

import { subDays } from "date-fns";

import { MESSAGE_HISTORY_LIMIT_DAYS, POST_TYPES } from "@/providers/networks";
import {
  addPostMetricSnapshots,
  upsertProfileMetricsDaily,
} from "@/server/repositories/metrics";
import { storeProviderMessages } from "@/server/repositories/messages";
import {
  findProfileForProvider,
  markProfileSynced,
} from "@/server/repositories/social-profiles";
import { getDb } from "@/server/db";

import { providerFor } from "./provider-context";

function day(date: Date) {
  return date.toISOString().slice(0, 10);
}

export interface SyncResult {
  messages: number;
  metricDays: number;
}

/**
 * Pulls messages and metrics for one profile from its provider and stores
 * them: messages created since `since` (never further back than the
 * network's history limit), daily profile metrics for those days, and
 * lifetime metrics for the profile's newly stored posts. Only calls what
 * the provider's capabilities allow. Disconnected profiles are skipped.
 */
export async function syncProfile(
  workspaceId: string,
  profileId: string,
  options: { since: Date; now?: Date },
): Promise<SyncResult> {
  const db = getDb();
  const profile = await findProfileForProvider(workspaceId, profileId, db);
  if (!profile || profile.connectionStatus === "DISCONNECTED") {
    return { messages: 0, metricDays: 0 };
  }
  const now = options.now ?? new Date();
  const limitDays = MESSAGE_HISTORY_LIMIT_DAYS[profile.networkType];
  const since =
    limitDays && options.since < subDays(now, limitDays)
      ? subDays(now, limitDays)
      : options.since;

  const { provider, context } = providerFor(profile);
  const capabilities = provider.capabilities(profile.networkType);
  let stored: Awaited<ReturnType<typeof storeProviderMessages>> = [];
  let metricDays = 0;

  if (capabilities.fetchMessages) {
    const messages = await provider.fetchMessages(context, since, now);
    stored = await storeProviderMessages(workspaceId, profile, messages, db);
  }

  if (capabilities.fetchProfileMetrics) {
    // Metrics for complete days only: yesterday is the last one.
    const end = subDays(now, 1);
    if (since <= end) {
      const days = await provider.fetchProfileMetrics(context, {
        start: day(since),
        end: day(end),
      });
      await upsertProfileMetricsDaily(workspaceId, profile.id, days, db);
      metricDays = days.length;
    }
  }

  if (capabilities.fetchPostMetrics) {
    const posts = stored.filter(
      ({ message }) =>
        message.sentByProfile &&
        ["POST", "AD"].includes(POST_TYPES[message.postType].kind),
    );
    if (posts.length > 0) {
      const results = await provider.fetchPostMetrics(
        context,
        posts.map(({ message }) => message),
      );
      const idByGuid = new Map(posts.map((p) => [p.message.guid, p.id]));
      await addPostMetricSnapshots(
        workspaceId,
        results
          .filter((r) => idByGuid.has(r.guid))
          .map((r) => ({
            messageId: idByGuid.get(r.guid)!,
            metrics: r.metrics,
          })),
        now,
        db,
      );
    }
  }

  await markProfileSynced(workspaceId, profile.id, now, db);
  return { messages: stored.length, metricDays };
}
