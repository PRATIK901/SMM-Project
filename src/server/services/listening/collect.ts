import "server-only";

import { LISTENING_NETWORKS } from "@/lib/listening/fields";
import {
  matchesTopicQuery,
  searchableText,
  themeIdsFor,
} from "@/lib/listening/topic";
import { getListeningSource } from "@/providers/listening";
import {
  deleteTopicMessages,
  findTopicForCollection,
  listConnectedListeningProfiles,
  listMessagesForTheming,
  replaceMessageThemes,
  setTopicCollected,
  storeListeningMessages,
} from "@/server/repositories/listening";

const DAY_MS = 86_400_000;
/** Each run looks back this far before the last run (guids de-duplicate). */
export const COLLECT_OVERLAP_MS = 60 * 60_000;

export interface CollectResult {
  /** New messages stored. */
  stored: number;
  /** Messages the source returned that didn't match the topic. */
  skipped: number;
  since: Date;
  until: Date;
}

/**
 * Collects a topic's messages from the listening source and stores them.
 *
 * - Public messages are kept only if they match the topic's query (its
 *   networks, keywords any/all, words to exclude). Messages from the
 *   workspace's connected profiles are kept as "Connected Profile Data".
 * - Each message gets the themes whose keywords it contains.
 * - The window starts at the last run (minus an overlap), or `backfillDays`
 *   back for a new topic or a reset; `since` overrides it (demo data).
 * - `reset` deletes the topic's messages first (its query changed).
 */
export async function collectTopic(
  workspaceId: string,
  topicId: string,
  now: Date,
  options: { reset?: boolean; since?: Date } = {},
): Promise<CollectResult | null> {
  const topic = await findTopicForCollection(workspaceId, topicId);
  if (!topic) return null;
  const source = getListeningSource();
  const backfillStart = new Date(now.getTime() - source.backfillDays * DAY_MS);
  const fresh = options.reset || !topic.lastCollectedAt;
  const since =
    options.since ??
    (fresh
      ? backfillStart
      : new Date(
          Math.max(
            topic.lastCollectedAt!.getTime() - COLLECT_OVERLAP_MS,
            backfillStart.getTime(),
          ),
        ));
  const until = now;
  if (since >= until) return { stored: 0, skipped: 0, since, until };

  const networks =
    topic.networks.length > 0 ? topic.networks : [...LISTENING_NETWORKS];
  const themes = topic.themeGroups.flatMap((g) => g.themes);
  const connectedProfiles = await listConnectedListeningProfiles(
    workspaceId,
    networks,
  );
  const connectedIds = new Set(connectedProfiles.map((p) => p.id));

  const messages = await source.collect({
    topicId: topic.id,
    keywords: topic.keywords,
    keywordMode: topic.keywordMode,
    excludeTerms: topic.excludeTerms,
    networks,
    relatedTerms: [...new Set(themes.flatMap((t) => t.keywords))],
    connectedProfiles,
    since,
    until,
  });

  const query = {
    keywords: topic.keywords,
    keywordMode: topic.keywordMode,
    excludeTerms: topic.excludeTerms,
    networks,
  };
  const kept = [];
  for (const message of messages) {
    if (message.createdTime < since || message.createdTime >= until) continue;
    if (!networks.includes(message.network)) continue;
    const text = searchableText(message);
    const connected =
      message.customerProfileId !== null &&
      connectedIds.has(message.customerProfileId);
    if (!connected) {
      if (!matchesTopicQuery(query, { network: message.network, text })) {
        continue;
      }
      message.customerProfileId = null;
    }
    kept.push({ message, themeIds: themeIdsFor(themes, text) });
  }

  if (options.reset) await deleteTopicMessages(workspaceId, topicId);
  const stored = await storeListeningMessages(workspaceId, topicId, kept);
  // Doc: availability_time — how far back data is available.
  await setTopicCollected(workspaceId, topicId, {
    lastCollectedAt: until,
    ...(fresh || options.since ? { availabilityTime: since } : {}),
  });
  return { stored, skipped: messages.length - kept.length, since, until };
}

/** Re-applies the topic's keyword themes to every stored message. */
export async function rethemeTopic(workspaceId: string, topicId: string) {
  const topic = await findTopicForCollection(workspaceId, topicId);
  if (!topic) return 0;
  const themes = topic.themeGroups.flatMap((g) => g.themes);
  let afterId: string | undefined;
  let count = 0;
  for (;;) {
    const page = await listMessagesForTheming(workspaceId, topicId, {
      afterId,
      take: 500,
    });
    if (page.length === 0) break;
    await replaceMessageThemes(
      workspaceId,
      page.map((m) => ({
        messageId: m.id,
        themeIds: themeIdsFor(themes, searchableText(m)),
      })),
    );
    count += page.length;
    afterId = page[page.length - 1]!.id;
  }
  return count;
}
