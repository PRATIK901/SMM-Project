import "server-only";

import type {
  CasePriority,
  CaseStatus,
  CaseType,
  PostType,
} from "@/generated/prisma/enums";
import type { DemoListeningMessage } from "@/providers/demo/listening";

import { type Db, resolveDb } from "./db";

/** The group "Load demo data" created, if any (at most one per workspace). */
export async function findDemoGroup(workspaceId: string, db?: Db) {
  return resolveDb(db).group.findFirst({
    where: { workspaceId, demoData: true },
    select: { id: true, name: true },
  });
}

export async function createDemoGroup(
  workspaceId: string,
  name: string,
  db?: Db,
) {
  return resolveDb(db).group.create({
    data: { workspaceId, name, demoData: true },
    select: { id: true },
  });
}

export async function countDemoProfiles(workspaceId: string, db?: Db) {
  return resolveDb(db).socialProfile.count({
    where: { workspaceId, demoData: true },
  });
}

/** Messages of the given types on the given profiles, newest first. */
export async function listMessagesForProfiles(
  workspaceId: string,
  filter: {
    profileIds: string[];
    postTypes: PostType[];
    fromGuids?: string[];
    take: number;
  },
  db?: Db,
) {
  return resolveDb(db).message.findMany({
    where: {
      workspaceId,
      profileId: { in: filter.profileIds },
      postType: { in: filter.postTypes },
      ...(filter.fromGuids ? { fromGuid: { in: filter.fromGuids } } : {}),
    },
    orderBy: { createdTime: "desc" },
    take: filter.take,
    select: {
      id: true,
      profileId: true,
      postType: true,
      text: true,
      createdTime: true,
      replies: { select: { id: true, fromGuid: true }, take: 3 },
    },
  });
}

/**
 * Published posts: for each message, a post with that profile and a
 * PUBLISHED delivery linked to the message, and the message linked back to
 * the post. A handful of statements whatever the count.
 */
export async function createPublishedPosts(
  workspaceId: string,
  input: {
    groupId: string;
    createdById: string;
    messages: {
      profileId: string;
      messageId: string;
      text: string | null;
      publishedAt: Date;
    }[];
  },
  db: Db,
) {
  if (input.messages.length === 0) return 0;
  const rows = input.messages.map((m) => ({
    ...m,
    postId: crypto.randomUUID(),
    scheduledTime: new Date(
      Math.floor(m.publishedAt.getTime() / 60_000) * 60_000,
    ),
  }));
  await db.publishingPost.createMany({
    data: rows.map((r) => ({
      id: r.postId,
      workspaceId,
      groupId: input.groupId,
      text: r.text,
      isDraft: false,
      createdById: input.createdById,
      createdAt: r.publishedAt,
    })),
  });
  await db.publishingPostProfile.createMany({
    data: rows.map((r) => ({
      workspaceId,
      publishingPostId: r.postId,
      profileId: r.profileId,
    })),
  });
  await db.postDelivery.createMany({
    data: rows.map((r) => ({
      workspaceId,
      publishingPostId: r.postId,
      profileId: r.profileId,
      scheduledTime: r.scheduledTime,
      deliveryStatus: "PUBLISHED" as const,
      publishedMessageId: r.messageId,
    })),
  });
  await db.$executeRaw`
    UPDATE messages AS m
    SET "publishingPostId" = v.post_id
    FROM unnest(
      ${rows.map((r) => r.messageId)}::uuid[],
      ${rows.map((r) => r.postId)}::uuid[]
    ) AS v(message_id, post_id)
    WHERE m."workspaceId" = ${workspaceId}::uuid AND m.id = v.message_id`;
  return rows.length;
}

/** A post with PENDING deliveries (scheduled), or a draft (no deliveries). */
export async function createPlannedPost(
  workspaceId: string,
  input: {
    groupId: string;
    profileIds: string[];
    text: string;
    createdById: string;
    scheduledTime: Date | null;
  },
  db?: Db,
) {
  return resolveDb(db).publishingPost.create({
    data: {
      workspaceId,
      groupId: input.groupId,
      text: input.text,
      isDraft: input.scheduledTime === null,
      createdById: input.createdById,
      profiles: {
        create: input.profileIds.map((profileId) => ({ profileId })),
      },
      deliveries: input.scheduledTime
        ? {
            create: input.profileIds.map((profileId) => ({
              profileId,
              scheduledTime: input.scheduledTime!,
            })),
          }
        : undefined,
    },
    select: { id: true },
  });
}

export async function createCaseForMessages(
  workspaceId: string,
  input: {
    groupId: string;
    type: CaseType;
    priority: CasePriority;
    status: CaseStatus;
    createdById: string;
    createdTime: Date;
    latestActivityTime: Date;
    receivedMessageId: string;
    sentMessageIds: string[];
  },
  db?: Db,
) {
  return resolveDb(db).case.create({
    data: {
      workspaceId,
      groupId: input.groupId,
      type: input.type,
      priority: input.priority,
      status: input.status,
      createdById: input.createdById,
      createdTime: input.createdTime,
      updatedTime: input.latestActivityTime,
      latestActivityTime: input.latestActivityTime,
      lastClosedTime:
        input.status === "CLOSED" ? input.latestActivityTime : null,
      messages: {
        create: [
          {
            messageId: input.receivedMessageId,
            direction: "RECEIVED",
            isAnchor: true,
          },
          ...input.sentMessageIds.map((messageId) => ({
            messageId,
            direction: "SENT" as const,
          })),
        ],
      },
    },
    select: { id: true },
  });
}

export async function createTopicWithThemes(
  workspaceId: string,
  input: {
    groupId: string;
    name: string;
    topicType: string;
    description: string;
    keywords: string[];
    themeGroup: string;
    themes: string[];
    availabilityTime: Date;
  },
  db?: Db,
) {
  const client = resolveDb(db);
  const topic = await client.topic.create({
    data: {
      workspaceId,
      groupId: input.groupId,
      name: input.name,
      topicType: input.topicType,
      description: input.description,
      keywords: input.keywords,
      availabilityTime: input.availabilityTime,
      themeGroups: {
        create: {
          name: input.themeGroup,
          themes: {
            create: input.themes.map((name) => ({ name })),
          },
        },
      },
    },
    select: {
      id: true,
      themeGroups: { select: { themes: { select: { id: true, name: true } } } },
    },
  });
  const order = new Map(input.themes.map((name, i) => [name, i]));
  const themeIds = topic.themeGroups[0].themes
    .sort((a, b) => order.get(a.name)! - order.get(b.name)!)
    .map((t) => t.id);
  return { id: topic.id, themeIds };
}

export async function insertListeningMessages(
  workspaceId: string,
  topicId: string,
  themeIds: string[],
  messages: DemoListeningMessage[],
  db?: Db,
) {
  const client = resolveDb(db);
  const rows = messages.map((m) => ({ id: crypto.randomUUID(), message: m }));
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    await client.listeningMessage.createMany({
      data: chunk.map(({ id, message: m }) => ({
        id,
        workspaceId,
        topicId,
        guid: m.guid,
        network: m.network,
        contentCategory: "TEXT" as const,
        createdTime: m.createdTime,
        text: m.text,
        fromName: m.fromName,
        fromScreenName: m.fromScreenName,
        fromFollowersCount: m.fromFollowersCount,
        hashtags: m.hashtags,
        keywords: m.keywords,
        sentiment: m.sentiment,
        sentimentRaw: m.sentimentRaw,
        language: m.language,
        locationCountry: m.locationCountry,
        likes: m.likes,
        replies: m.replies,
        sharesCount: m.sharesCount,
        engagements: m.engagements,
        impressions: m.impressions,
      })),
      skipDuplicates: true,
    });
    if (themeIds.length > 0) {
      await client.listeningMessageTheme.createMany({
        data: chunk.map(({ id, message: m }) => ({
          workspaceId,
          listeningMessageId: id,
          themeId: themeIds[m.themeIndex % themeIds.length],
        })),
        skipDuplicates: true,
      });
    }
  }
}

/**
 * Deletes everything "Load demo data" created in the workspace, in an
 * order the NoAction foreign keys allow: cases in the demo group (or on
 * demo profiles' messages) → links from other messages to demo posts →
 * demo profiles (their messages, metrics and deliveries cascade) → the demo
 * group (its posts, topics and listening data cascade).
 */
export async function deleteDemoData(workspaceId: string, db: Db) {
  const group = await findDemoGroup(workspaceId, db);
  const cases = await db.case.deleteMany({
    where: {
      workspaceId,
      OR: [
        ...(group ? [{ groupId: group.id }] : []),
        { messages: { some: { message: { profile: { demoData: true } } } } },
      ],
    },
  });
  if (group) {
    await db.message.updateMany({
      where: { workspaceId, publishingPost: { groupId: group.id } },
      data: { publishingPostId: null },
    });
  }
  const profiles = await db.socialProfile.deleteMany({
    where: { workspaceId, demoData: true },
  });
  if (group) {
    await db.group.deleteMany({ where: { workspaceId, id: group.id } });
  }
  return {
    cases: cases.count,
    profiles: profiles.count,
    group: group !== null,
  };
}
