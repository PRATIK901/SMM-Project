import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type {
  CasePriority,
  CaseType,
  MessageActionType,
} from "@/generated/prisma/enums";
import { DOC_ACTION_TYPES } from "@/lib/inbox/activity";
import type { InboxFilters } from "@/lib/inbox/filters";

import { type Db, resolveDb } from "./db";

// ------------------------------------------------------------------ cursor

interface Cursor {
  /** created_time of the last message on the page (ISO). */
  t: string;
  /** Its id (ties on created_time). */
  id: string;
  /** The sort the cursor belongs to. */
  s: "asc" | "desc";
}

/** Opaque "next page" cursor, like the doc's next_cursor. */
export function encodeInboxCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

/** null when the cursor is invalid or belongs to another sort order. */
export function decodeInboxCursor(
  value: string,
  sort: "asc" | "desc",
): { createdTime: Date; id: string } | null {
  try {
    const parsed = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    ) as Partial<Cursor>;
    const createdTime = new Date(parsed.t ?? "");
    if (
      parsed.s !== sort ||
      typeof parsed.id !== "string" ||
      !/^[0-9a-f-]{36}$/.test(parsed.id) ||
      Number.isNaN(createdTime.getTime())
    ) {
      return null;
    }
    return { createdTime, id: parsed.id };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------- lists

const listSelect = {
  id: true,
  profileId: true,
  network: true,
  postType: true,
  text: true,
  title: true,
  fromGuid: true,
  fromName: true,
  fromScreenName: true,
  fromProfilePicture: true,
  createdTime: true,
  languageCode: true,
  visualMedia: true,
  parentMessageId: true,
  profile: { select: { name: true } },
  tags: {
    select: { tag: { select: { id: true, text: true } } },
    orderBy: { createdAt: "asc" },
  },
  caseLink: { select: { caseId: true } },
  actions: {
    where: { type: { in: ["COMPLETE", "REPLY"] as MessageActionType[] } },
    select: { type: true },
    distinct: ["type"],
  },
} as const satisfies Prisma.MessageSelect;

export type InboxListRow = Prisma.MessageGetPayload<{
  select: typeof listSelect;
}>;

/**
 * One page of the workspace's messages matching the doc-style filters,
 * sorted by created time (then id), after `after` (the cursor). Returns
 * up to `limit + 1` rows so the caller knows whether there is a next page.
 * Callers check that profileIds belong to groupId first.
 */
export async function listInboxMessages(
  workspaceId: string,
  filters: Omit<InboxFilters, "cursor">,
  after: { createdTime: Date; id: string } | null,
  db?: Db,
): Promise<InboxListRow[]> {
  const dir = filters.sort;
  const cmp = dir === "desc" ? "lt" : "gt";
  const where: Prisma.MessageWhereInput = {
    workspaceId,
    ...(filters.groupId
      ? { profile: { groups: { some: { groupId: filters.groupId } } } }
      : {}),
    ...(filters.profileIds?.length
      ? { profileId: { in: filters.profileIds } }
      : {}),
    ...(filters.createdFrom || filters.createdBefore
      ? {
          createdTime: {
            ...(filters.createdFrom ? { gte: filters.createdFrom } : {}),
            ...(filters.createdBefore ? { lt: filters.createdBefore } : {}),
          },
        }
      : {}),
    ...(filters.postTypes?.length
      ? { postType: { in: filters.postTypes } }
      : {}),
    ...(filters.languages?.length
      ? { languageCode: { in: filters.languages } }
      : {}),
    ...(filters.fromGuids?.length
      ? { fromGuid: { in: filters.fromGuids } }
      : {}),
    ...(filters.tagIds?.length
      ? { tags: { some: { tagId: { in: filters.tagIds } } } }
      : {}),
    ...(filters.actionSince
      ? {
          actions: {
            some: {
              type: { in: [...DOC_ACTION_TYPES] },
              actionTime: { gte: filters.actionSince },
            },
          },
        }
      : {}),
    ...(after
      ? {
          OR: [
            { createdTime: { [cmp]: after.createdTime } },
            { createdTime: after.createdTime, id: { [cmp]: after.id } },
          ],
        }
      : {}),
  };
  return resolveDb(db).message.findMany({
    where,
    orderBy: [{ createdTime: dir }, { id: dir }],
    take: filters.limit + 1,
    select: listSelect,
  });
}

// ------------------------------------------------------------------ detail

const threadSelect = {
  id: true,
  postType: true,
  text: true,
  fromName: true,
  fromScreenName: true,
  fromProfilePicture: true,
  createdTime: true,
  visualMedia: true,
  sentBy: { select: { name: true, email: true } },
} as const satisfies Prisma.MessageSelect;

/** How many ancestors of a message the detail pane shows. */
const MAX_ANCESTORS = 10;
const MAX_REPLIES = 100;

/** One message with everything the detail pane shows. */
export async function findInboxMessage(
  workspaceId: string,
  messageId: string,
  db?: Db,
) {
  const client = resolveDb(db);
  const message = await client.message.findFirst({
    where: { workspaceId, id: messageId },
    select: {
      id: true,
      guid: true,
      network: true,
      postType: true,
      contentCategory: true,
      text: true,
      title: true,
      permaLink: true,
      fromGuid: true,
      fromName: true,
      fromScreenName: true,
      fromProfilePicture: true,
      createdTime: true,
      languageCode: true,
      visualMedia: true,
      clickthroughLink: true,
      hashtags: true,
      reviewRatings: true,
      parentMessageId: true,
      publishingPostId: true,
      sentBy: { select: { name: true, email: true } },
      profile: {
        select: {
          id: true,
          name: true,
          nativeName: true,
          networkType: true,
          providerKey: true,
          connectionStatus: true,
          groups: { select: { groupId: true } },
        },
      },
      tags: {
        select: { tag: { select: { id: true, text: true } } },
        orderBy: { createdAt: "asc" },
      },
      caseLink: {
        select: {
          direction: true,
          case: {
            select: {
              id: true,
              type: true,
              priority: true,
              status: true,
              createdTime: true,
              _count: { select: { messages: true } },
            },
          },
        },
      },
      actions: {
        orderBy: { actionTime: "asc" },
        select: {
          id: true,
          type: true,
          actionTime: true,
          actor: { select: { name: true, email: true } },
        },
      },
      replies: {
        where: { workspaceId },
        orderBy: [{ createdTime: "asc" }, { id: "asc" }],
        take: MAX_REPLIES,
        select: threadSelect,
      },
    },
  });
  if (!message) return null;

  // Ancestors, nearest first, then reversed to read top-down.
  const ancestors: Prisma.MessageGetPayload<{
    select: typeof threadSelect & { parentMessageId: true };
  }>[] = [];
  let parentId = message.parentMessageId;
  const seen = new Set([message.id]);
  while (parentId && ancestors.length < MAX_ANCESTORS && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = await client.message.findFirst({
      where: { workspaceId, id: parentId },
      select: { ...threadSelect, parentMessageId: true },
    });
    if (!parent) break;
    ancestors.push(parent);
    parentId = parent.parentMessageId;
  }
  return { ...message, ancestors: ancestors.reverse() };
}

export type InboxMessageDetail = NonNullable<
  Awaited<ReturnType<typeof findInboxMessage>>
>;

// ----------------------------------------------------------------- options

/** Groups, profiles, tags and languages for the filter bar. */
export async function listInboxFilterOptions(workspaceId: string, db?: Db) {
  const client = resolveDb(db);
  const [groups, profiles, tags, languages] = await Promise.all([
    client.group.findMany({
      where: { workspaceId },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        profiles: { select: { profileId: true } },
      },
    }),
    client.socialProfile.findMany({
      where: { workspaceId },
      orderBy: [{ networkType: "asc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        networkType: true,
        providerKey: true,
        connectionStatus: true,
      },
    }),
    client.tag.findMany({
      where: { workspaceId, active: true },
      orderBy: { text: "asc" },
      select: {
        id: true,
        text: true,
        anyGroup: true,
        groups: { select: { groupId: true } },
      },
    }),
    client.message.findMany({
      where: { workspaceId, languageCode: { not: null } },
      distinct: ["languageCode"],
      select: { languageCode: true },
    }),
  ]);
  return {
    groups,
    profiles,
    tags,
    languages: languages
      .map((l) => l.languageCode!)
      .sort((a, b) => a.localeCompare(b)),
  };
}

/** How many of `profileIds` are in the workspace's group. */
export async function countProfilesInGroup(
  workspaceId: string,
  groupId: string,
  profileIds: string[],
  db?: Db,
) {
  if (profileIds.length === 0) return 0;
  return resolveDb(db).socialProfileGroup.count({
    where: { workspaceId, groupId, profileId: { in: profileIds } },
  });
}

// ----------------------------------------------------------------- actions

/** What an action needs to know about each message. */
export async function findMessagesForActions(
  workspaceId: string,
  messageIds: string[],
  db?: Db,
) {
  return resolveDb(db).message.findMany({
    where: { workspaceId, id: { in: messageIds } },
    select: {
      id: true,
      guid: true,
      postType: true,
      profileId: true,
      sentById: true,
      publishingPostId: true,
      profile: {
        select: { name: true, groups: { select: { groupId: true } } },
      },
      caseLink: { select: { caseId: true } },
      tags: { select: { tagId: true } },
      actions: {
        where: { type: { in: ["COMPLETE", "LIKE"] as MessageActionType[] } },
        select: { type: true },
      },
    },
  });
}

export type MessageForAction = Awaited<
  ReturnType<typeof findMessagesForActions>
>[number];

export async function recordMessageActions(
  workspaceId: string,
  rows: {
    messageId: string;
    type: MessageActionType;
    actorId: string;
    actionTime: Date;
  }[],
  db?: Db,
) {
  if (rows.length === 0) return 0;
  const { count } = await resolveDb(db).messageAction.createMany({
    data: rows.map((r) => ({ ...r, workspaceId })),
  });
  return count;
}

/** Adds tags; existing pairs are kept. Callers check tags and messages. */
export async function addMessageTags(
  workspaceId: string,
  pairs: { messageId: string; tagId: string }[],
  db?: Db,
) {
  if (pairs.length === 0) return 0;
  const { count } = await resolveDb(db).messageTag.createMany({
    data: pairs.map((p) => ({ ...p, workspaceId })),
    skipDuplicates: true,
  });
  return count;
}

export async function removeMessageTag(
  workspaceId: string,
  messageId: string,
  tagId: string,
  db?: Db,
) {
  const { count } = await resolveDb(db).messageTag.deleteMany({
    where: { workspaceId, messageId, tagId },
  });
  return count;
}

/**
 * Bumps updatedAt so the live-update trigger tells other open inboxes
 * that these messages changed (actions live in other tables).
 */
export async function touchMessages(
  workspaceId: string,
  messageIds: string[],
  now: Date,
  db?: Db,
) {
  if (messageIds.length === 0) return 0;
  const { count } = await resolveDb(db).message.updateMany({
    where: { workspaceId, id: { in: messageIds } },
    data: { updatedAt: now },
  });
  return count;
}

/** Tags that exist, are active, and where each may be used. */
export async function findUsableTags(
  workspaceId: string,
  tagIds: string[],
  db?: Db,
) {
  return resolveDb(db).tag.findMany({
    where: { workspaceId, id: { in: tagIds }, active: true },
    select: {
      id: true,
      text: true,
      anyGroup: true,
      groups: { select: { groupId: true } },
    },
  });
}

// ------------------------------------------------------------------- cases

/** Cases a message can be added to (not closed), newest activity first. */
export async function listOpenCases(workspaceId: string, db?: Db, take = 50) {
  return resolveDb(db).case.findMany({
    where: { workspaceId, status: { not: "CLOSED" } },
    orderBy: { latestActivityTime: "desc" },
    take,
    select: {
      id: true,
      type: true,
      priority: true,
      status: true,
      createdTime: true,
      messages: {
        where: { isAnchor: true },
        take: 1,
        select: {
          message: {
            select: { text: true, fromName: true, fromScreenName: true },
          },
        },
      },
      _count: { select: { messages: true } },
    },
  });
}

export async function findCaseForInbox(
  workspaceId: string,
  caseId: string,
  db?: Db,
) {
  return resolveDb(db).case.findFirst({
    where: { workspaceId, id: caseId },
    select: { id: true, status: true },
  });
}

/** Creates a case with `messages`; the first is its anchor. */
export async function createCaseWithMessages(
  workspaceId: string,
  input: {
    groupId: string | null;
    type: CaseType | null;
    priority: CasePriority;
    createdById: string;
    now: Date;
    messages: { messageId: string; direction: "RECEIVED" | "SENT" }[];
  },
  db?: Db,
) {
  return resolveDb(db).case.create({
    data: {
      workspaceId,
      groupId: input.groupId,
      type: input.type,
      priority: input.priority,
      createdById: input.createdById,
      createdTime: input.now,
      updatedTime: input.now,
      latestActivityTime: input.now,
      messages: {
        create: input.messages.map((m, i) => ({
          messageId: m.messageId,
          direction: m.direction,
          isAnchor: i === 0,
        })),
      },
    },
    select: { id: true },
  });
}

/** Adds messages to a case and records the activity. */
export async function addMessagesToCase(
  workspaceId: string,
  caseId: string,
  messages: { messageId: string; direction: "RECEIVED" | "SENT" }[],
  now: Date,
  db?: Db,
) {
  const client = resolveDb(db);
  const { count } = await client.caseMessage.createMany({
    data: messages.map((m) => ({ ...m, workspaceId, caseId })),
  });
  // The doc: latest_activity_time covers new social messages; updated_time
  // is for case metadata only, so it is left alone.
  await client.case.updateMany({
    where: { workspaceId, id: caseId },
    data: { latestActivityTime: now },
  });
  return count;
}
