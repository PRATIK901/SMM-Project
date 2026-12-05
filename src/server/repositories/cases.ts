import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type {
  CaseEventType,
  CaseMessageDirection,
  CaseStatus,
} from "@/generated/prisma/enums";
import type { CaseFilters, CaseSort } from "@/lib/cases/filters";
import { BY_RULE } from "@/lib/cases/labels";
import type { CaseTimes } from "@/lib/cases/times";

import { type Db, resolveDb } from "./db";

// ------------------------------------------------------------------ cursor

interface Cursor {
  /** The sort field's value on the last case of the page (ISO). */
  t: string;
  /** Its id (ties). */
  id: string;
  /** The sort the cursor belongs to. */
  s: CaseSort;
}

/** Opaque "next page" cursor, like the doc's next_cursor. */
export function encodeCaseCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

/** null when the cursor is invalid or belongs to another sort. */
export function decodeCaseCursor(
  value: string,
  sort: CaseSort,
): { time: Date; id: string } | null {
  try {
    const parsed = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    ) as Partial<Cursor>;
    const time = new Date(parsed.t ?? "");
    if (
      parsed.s !== sort ||
      typeof parsed.id !== "string" ||
      !/^[0-9a-f-]{36}$/.test(parsed.id) ||
      Number.isNaN(time.getTime())
    ) {
      return null;
    }
    return { time, id: parsed.id };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------- lists

const userName = { select: { id: true, name: true, email: true } } as const;

const listSelect = {
  id: true,
  type: true,
  priority: true,
  status: true,
  createdTime: true,
  updatedTime: true,
  latestActivityTime: true,
  lastClosedTime: true,
  assignedByRule: true,
  queue: { select: { id: true, name: true } },
  createdBy: userName,
  assignedBy: userName,
  assignees: { select: { user: userName } },
  tags: {
    orderBy: { updatedTime: "asc" },
    select: { tag: { select: { id: true, text: true } } },
  },
  messages: {
    where: { isAnchor: true },
    take: 1,
    select: {
      message: {
        select: {
          text: true,
          title: true,
          fromName: true,
          fromScreenName: true,
          network: true,
          postType: true,
        },
      },
    },
  },
  _count: { select: { messages: true, comments: true } },
} satisfies Prisma.CaseSelect;

export type CaseListRow = Prisma.CaseGetPayload<{ select: typeof listSelect }>;

function range(from?: Date, before?: Date) {
  if (!from && !before) return undefined;
  return { ...(from ? { gte: from } : {}), ...(before ? { lt: before } : {}) };
}

function filtersWhere(
  workspaceId: string,
  f: CaseFilters,
): Prisma.CaseWhereInput {
  const and: Prisma.CaseWhereInput[] = [];
  if (f.assignedBy?.length) {
    const users = f.assignedBy.filter((v) => v !== BY_RULE);
    const or: Prisma.CaseWhereInput[] = [];
    if (users.length) {
      or.push({ assignedById: { in: users }, assignedByRule: false });
    }
    if (f.assignedBy.includes(BY_RULE)) or.push({ assignedByRule: true });
    and.push({ OR: or });
  }
  if (f.excludeTagIds?.length) {
    and.push({ tags: { none: { tagId: { in: f.excludeTagIds } } } });
  }
  return {
    workspaceId,
    createdTime: range(f.createdFrom, f.createdBefore),
    updatedTime: range(f.updatedFrom, f.updatedBefore),
    latestActivityTime: range(f.activityFrom, f.activityBefore),
    ...(f.queueIds?.length ? { queueId: { in: f.queueIds } } : {}),
    ...(f.types?.length ? { type: { in: f.types } } : {}),
    ...(f.priorities?.length ? { priority: { in: f.priorities } } : {}),
    ...(f.statuses?.length ? { status: { in: f.statuses } } : {}),
    ...(f.tagIds?.length
      ? { tags: { some: { tagId: { in: f.tagIds } } } }
      : {}),
    ...(f.assignedTo?.length
      ? { assignees: { some: { userId: { in: f.assignedTo } } } }
      : {}),
    ...(f.createdBy?.length ? { createdById: { in: f.createdBy } } : {}),
    ...(and.length ? { AND: and } : {}),
  };
}

/**
 * One page of cases, plus one extra row to tell whether there's a next
 * page. Keyset order on (sort field, id), so equal times never skip or
 * repeat.
 */
export async function listCases(
  workspaceId: string,
  filters: CaseFilters,
  after: { time: Date; id: string } | null,
  db?: Db,
): Promise<CaseListRow[]> {
  const field = filters.sort.startsWith("updated_time")
    ? "updatedTime"
    : "createdTime";
  const dir = filters.sort.endsWith(":asc") ? "asc" : "desc";
  const op = dir === "asc" ? "gt" : "lt";
  const where = filtersWhere(workspaceId, filters);
  if (after) {
    where.OR = [
      { [field]: { [op]: after.time } } as Prisma.CaseWhereInput,
      { [field]: after.time, id: { [op]: after.id } } as Prisma.CaseWhereInput,
    ];
  }
  return resolveDb(db).case.findMany({
    where,
    orderBy: [
      { [field]: dir } as Prisma.CaseOrderByWithRelationInput,
      { id: dir },
    ],
    take: filters.limit + 1,
    select: listSelect,
  });
}

/** Everything the case detail page shows. */
export async function findCaseDetail(
  workspaceId: string,
  caseId: string,
  db?: Db,
) {
  return resolveDb(db).case.findFirst({
    where: { workspaceId, id: caseId },
    select: {
      ...listSelect,
      group: { select: { id: true, name: true } },
      tags: {
        orderBy: { updatedTime: "asc" },
        select: {
          updatedTime: true,
          updatedBy: userName,
          tag: { select: { id: true, text: true } },
        },
      },
      messages: {
        orderBy: { message: { createdTime: "asc" } },
        select: {
          direction: true,
          isAnchor: true,
          message: {
            select: {
              id: true,
              network: true,
              postType: true,
              text: true,
              title: true,
              fromName: true,
              fromScreenName: true,
              fromProfilePicture: true,
              createdTime: true,
              permaLink: true,
              visualMedia: true,
              parentMessageId: true,
              sentBy: userName,
              profile: {
                select: {
                  id: true,
                  name: true,
                  networkType: true,
                  connectionStatus: true,
                  providerKey: true,
                },
              },
            },
          },
        },
      },
      comments: {
        orderBy: { createdAt: "asc" },
        select: { id: true, body: true, createdAt: true, author: userName },
      },
      events: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          type: true,
          data: true,
          byRule: true,
          createdAt: true,
          actor: userName,
        },
      },
    },
  });
}

export type CaseDetailRow = NonNullable<
  Awaited<ReturnType<typeof findCaseDetail>>
>;

/** Queues, tags and members for the filters and the detail page. */
export async function listCaseOptions(workspaceId: string, db?: Db) {
  const client = resolveDb(db);
  const [queues, tags, members, groups] = await Promise.all([
    client.queue.findMany({
      where: { workspaceId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, autoAssign: true },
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
    client.membership.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "asc" },
      select: { role: true, user: userName },
    }),
    client.group.findMany({
      where: { workspaceId },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  return { queues, tags, members, groups };
}

/** Open (not closed) cases: assigned to `userId`, and per queue. */
export async function countOpenCases(
  workspaceId: string,
  userId: string,
  db?: Db,
) {
  const client = resolveDb(db);
  const open = { workspaceId, status: { not: "CLOSED" as CaseStatus } };
  const [mine, all, byQueue] = await Promise.all([
    client.case.count({
      where: { ...open, assignees: { some: { userId } } },
    }),
    client.case.count({ where: open }),
    client.case.groupBy({
      by: ["queueId"],
      where: { ...open, queueId: { not: null } },
      _count: { _all: true },
    }),
  ]);
  return {
    mine,
    all,
    byQueue: new Map(byQueue.map((q) => [q.queueId!, q._count._all])),
  };
}

// ---------------------------------------------------------------- changes

export interface LockedCase extends CaseTimes {
  id: string;
  status: CaseStatus;
  queueId: string | null;
  groupId: string | null;
}

/**
 * Reads a case and locks its row until the transaction ends, so two
 * changes at once can't both compute times from the same old values.
 */
export async function lockCase(
  workspaceId: string,
  caseId: string,
  db: Db,
): Promise<LockedCase | null> {
  const rows = await db.$queryRaw<LockedCase[]>`
    SELECT id, status, "queueId", "groupId", "createdTime", "updatedTime",
           "latestActivityTime", "lastClosedTime"
      FROM "cases"
     WHERE "workspaceId" = ${workspaceId}::uuid AND id = ${caseId}::uuid
       FOR UPDATE`;
  return rows[0] ?? null;
}

export async function updateCase(
  workspaceId: string,
  caseId: string,
  data: Prisma.CaseUncheckedUpdateManyInput,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).case.updateMany({
    where: { workspaceId, id: caseId },
    data,
  });
  return count;
}

export async function recordCaseEvents(
  workspaceId: string,
  rows: {
    caseId: string;
    actorId: string | null;
    byRule?: boolean;
    type: CaseEventType;
    data?: Prisma.InputJsonValue;
    createdAt: Date;
  }[],
  db?: Db,
) {
  if (rows.length === 0) return 0;
  const { count } = await resolveDb(db).caseEvent.createMany({
    data: rows.map((r) => ({ ...r, workspaceId })),
  });
  return count;
}

export async function listCaseAssigneeIds(
  workspaceId: string,
  caseId: string,
  db?: Db,
): Promise<string[]> {
  const rows = await resolveDb(db).caseAssignee.findMany({
    where: { workspaceId, caseId },
    orderBy: { userId: "asc" },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

/** Replaces a case's assignees (the doc's assigned_to). */
export async function setCaseAssignees(
  workspaceId: string,
  caseId: string,
  userIds: string[],
  db?: Db,
) {
  const client = resolveDb(db);
  await client.caseAssignee.deleteMany({ where: { workspaceId, caseId } });
  if (userIds.length > 0) {
    await client.caseAssignee.createMany({
      data: userIds.map((userId) => ({ workspaceId, caseId, userId })),
    });
  }
}

/** Members of the workspace among `userIds`, with their roles. */
export async function findMembersByUserIds(
  workspaceId: string,
  userIds: string[],
  db?: Db,
) {
  return resolveDb(db).membership.findMany({
    where: { workspaceId, userId: { in: userIds } },
    select: { userId: true, role: true },
  });
}

/** Adds a tag (the doc's tags[].updated_by / updated_time). 0 if present. */
export async function addCaseTag(
  workspaceId: string,
  caseId: string,
  tagId: string,
  updatedById: string,
  now: Date,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).caseTag.createMany({
    data: [{ workspaceId, caseId, tagId, updatedById, updatedTime: now }],
    skipDuplicates: true,
  });
  return count;
}

export async function removeCaseTag(
  workspaceId: string,
  caseId: string,
  tagId: string,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).caseTag.deleteMany({
    where: { workspaceId, caseId, tagId },
  });
  return count;
}

export async function findTagForCase(
  workspaceId: string,
  tagId: string,
  db?: Db,
) {
  return resolveDb(db).tag.findFirst({
    where: { workspaceId, id: tagId },
    select: {
      id: true,
      text: true,
      active: true,
      anyGroup: true,
      groups: { select: { groupId: true } },
    },
  });
}

export async function createCaseComment(
  workspaceId: string,
  input: { caseId: string; authorId: string; body: string; now: Date },
  db?: Db,
) {
  return resolveDb(db).caseComment.create({
    data: {
      workspaceId,
      caseId: input.caseId,
      authorId: input.authorId,
      body: input.body,
      createdAt: input.now,
    },
    select: { id: true },
  });
}

/** Links messages to a case; ones already in a case are skipped. */
export async function linkMessagesToCase(
  workspaceId: string,
  caseId: string,
  messages: { messageId: string; direction: CaseMessageDirection }[],
  db?: Db,
): Promise<number> {
  if (messages.length === 0) return 0;
  const { count } = await resolveDb(db).caseMessage.createMany({
    data: messages.map((m) => ({ ...m, workspaceId, caseId })),
    skipDuplicates: true,
  });
  return count;
}

/** The case each of these messages is in (messages in no case are left out). */
export async function findCaseIdsForMessages(
  workspaceId: string,
  messageIds: string[],
  db?: Db,
): Promise<Map<string, string>> {
  if (messageIds.length === 0) return new Map();
  const rows = await resolveDb(db).caseMessage.findMany({
    where: { workspaceId, messageId: { in: messageIds } },
    select: { messageId: true, caseId: true },
  });
  return new Map(rows.map((r) => [r.messageId, r.caseId]));
}

// ---------------------------------------------------------- round-robin

/** Reads a queue and locks it, so two new cases don't get the same turn. */
export async function lockQueue(workspaceId: string, queueId: string, db: Db) {
  const rows = await db.$queryRaw<
    { id: string; autoAssign: boolean; lastAssignedUserId: string | null }[]
  >`
    SELECT id, "autoAssign", "lastAssignedUserId"
      FROM "queues"
     WHERE "workspaceId" = ${workspaceId}::uuid AND id = ${queueId}::uuid
       FOR UPDATE`;
  return rows[0] ?? null;
}

/**
 * Members of the queue's teams (the doc's associated_teams), each once,
 * in a stable order (by user id), with their workspace roles.
 */
export async function listQueueTeamMembers(
  workspaceId: string,
  queueId: string,
  db?: Db,
) {
  const rows = await resolveDb(db).teamMember.findMany({
    where: { workspaceId, team: { queues: { some: { queueId } } } },
    orderBy: { userId: "asc" },
    distinct: ["userId"],
    select: { userId: true, membership: { select: { role: true } } },
  });
  return rows.map((r) => ({ userId: r.userId, role: r.membership.role }));
}

export async function setQueueLastAssigned(
  workspaceId: string,
  queueId: string,
  userId: string,
  db?: Db,
) {
  await resolveDb(db).queue.updateMany({
    where: { workspaceId, id: queueId },
    data: { lastAssignedUserId: userId },
  });
}

export async function findQueueForCase(
  workspaceId: string,
  queueId: string,
  db?: Db,
) {
  return resolveDb(db).queue.findFirst({
    where: { workspaceId, id: queueId },
    select: { id: true, name: true },
  });
}
