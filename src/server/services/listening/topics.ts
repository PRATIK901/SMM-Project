import "server-only";

import type { TopicInput } from "@/lib/listening/topic";
import { getDb } from "@/server/db";
import {
  countTopics,
  createTopic,
  deleteTopic,
  findTopic,
  groupExists,
  lockTopicLimit,
  updateTopic,
} from "@/server/repositories/listening";
import { UserError } from "@/server/user-error";

import { type Actor, audit } from "../actor";
import { collectTopic, rethemeTopic } from "./collect";

export function topicLimitMessage(limit: number) {
  return `Your plan allows ${limit} listening topic${limit === 1 ? "" : "s"}. Delete one or upgrade to add another.`;
}

function definition(input: TopicInput) {
  return {
    name: input.name,
    topicType: input.topicType,
    description: input.description,
    groupId: input.groupId,
    keywords: input.keywords,
    keywordMode: input.keywordMode,
    excludeTerms: input.excludeTerms,
    networks: input.networks,
    themeGroups: input.themeGroups,
  };
}

/**
 * Creates a topic within the plan's topic limit (checked with the workspace
 * row locked, so two creates can't both take the last slot), then fills it
 * from the listening source. If filling fails, the topic stays and the
 * hourly collection job fills it later.
 */
export async function createTopicForActor(
  actor: Actor,
  input: TopicInput,
  now: Date = new Date(),
) {
  const workspaceId = actor.workspaceId;
  const topic = await getDb().$transaction(async (tx) => {
    const limit = await lockTopicLimit(workspaceId, tx);
    if (limit !== null && (await countTopics(workspaceId, tx)) >= limit) {
      throw new UserError(topicLimitMessage(limit));
    }
    if (!(await groupExists(workspaceId, input.groupId, tx))) {
      throw new UserError("Choose a group from this workspace.", "groupId");
    }
    const created = await createTopic(
      workspaceId,
      { ...definition(input), availabilityTime: null },
      tx,
    );
    await audit(
      tx,
      actor,
      "topic.created",
      { type: "topic", id: created.id },
      { name: input.name },
    );
    return created;
  });
  let collected: number | null = null;
  try {
    collected =
      (await collectTopic(workspaceId, topic.id, now, { reset: true }))
        ?.stored ?? 0;
  } catch (error) {
    console.error("Listening: first collection failed", error);
  }
  return { id: topic.id, collected };
}

function sameTerms(a: readonly string[], b: readonly string[]) {
  const norm = (x: readonly string[]) =>
    [...x]
      .map((t) => t.toLowerCase())
      .sort()
      .join("\n");
  return norm(a) === norm(b);
}

/**
 * Edits a topic. A changed query (keywords, any/all, exclusions, networks)
 * empties the topic and collects it again; changed themes are re-applied
 * to the stored messages.
 */
export async function updateTopicForActor(
  actor: Actor,
  input: TopicInput & { id: string },
  now: Date = new Date(),
) {
  const workspaceId = actor.workspaceId;
  const before = await findTopic(workspaceId, input.id);
  if (!before) throw new UserError("This topic no longer exists.");
  await getDb().$transaction(async (tx) => {
    if (!(await groupExists(workspaceId, input.groupId, tx))) {
      throw new UserError("Choose a group from this workspace.", "groupId");
    }
    if (!(await updateTopic(workspaceId, input.id, definition(input), tx))) {
      throw new UserError("This topic no longer exists.");
    }
    await audit(
      tx,
      actor,
      "topic.updated",
      { type: "topic", id: input.id },
      { name: input.name },
    );
  });

  const queryChanged =
    !sameTerms(before.keywords, input.keywords) ||
    before.keywordMode !== input.keywordMode ||
    !sameTerms(before.excludeTerms, input.excludeTerms) ||
    !sameTerms(before.networks, input.networks);
  const themesBefore = JSON.stringify(
    before.themeGroups.flatMap((g) =>
      g.themes.map((t) => [t.id, [...t.keywords].sort()]),
    ),
  );
  const after = await findTopic(workspaceId, input.id);
  const themesAfter = JSON.stringify(
    (after?.themeGroups ?? []).flatMap((g) =>
      g.themes.map((t) => [t.id, [...t.keywords].sort()]),
    ),
  );
  if (queryChanged) {
    await collectTopic(workspaceId, input.id, now, { reset: true });
    return { recollected: true };
  }
  if (themesBefore !== themesAfter) await rethemeTopic(workspaceId, input.id);
  return { recollected: false };
}

export async function deleteTopicForActor(actor: Actor, topicId: string) {
  await getDb().$transaction(async (tx) => {
    const topic = await findTopic(actor.workspaceId, topicId, tx);
    if (!topic || !(await deleteTopic(actor.workspaceId, topicId, tx))) {
      throw new UserError("This topic no longer exists.");
    }
    await audit(
      tx,
      actor,
      "topic.deleted",
      { type: "topic", id: topicId },
      { name: topic.name },
    );
  });
}
