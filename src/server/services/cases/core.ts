import "server-only";

import type {
  CaseMessageDirection,
  CasePriority,
  CaseType,
} from "@/generated/prisma/enums";
import { can } from "@/lib/auth/permissions";
import { nextRoundRobin } from "@/lib/cases/round-robin";
import {
  type CaseActivity,
  caseTimesAfter,
  initialCaseTimes,
} from "@/lib/cases/times";
import {
  findCaseIdsForMessages,
  linkMessagesToCase,
  listQueueTeamMembers,
  type LockedCase,
  lockCase,
  lockQueue,
  recordCaseEvents,
  setCaseAssignees,
  setQueueLastAssigned,
  updateCase,
} from "@/server/repositories/cases";
import type { Db } from "@/server/repositories/db";
import { findGroup } from "@/server/repositories/groups";
import { UserError } from "@/server/user-error";

import { type Actor, audit } from "../actor";

/**
 * Case building blocks shared by the inbox (create, add to case, replies),
 * the case page and message sync. Every one runs inside the caller's
 * transaction and applies the doc's time rules (src/lib/cases/times.ts)
 * to a case row locked for the rest of that transaction.
 */

export const CASE_NOT_FOUND = "That case no longer exists.";

/** Locks a case; refuses one that doesn't exist in the workspace. */
export async function lockCaseOrFail(
  db: Db,
  workspaceId: string,
  caseId: string,
): Promise<LockedCase> {
  const locked = await lockCase(workspaceId, caseId, db);
  if (!locked) throw new UserError(CASE_NOT_FOUND);
  return locked;
}

/** Applies one activity's time changes (plus any `extra` fields). */
export async function touchCase(
  db: Db,
  workspaceId: string,
  locked: LockedCase,
  activity: CaseActivity,
  now: Date,
  extra: Parameters<typeof updateCase>[2] = {},
) {
  const times = caseTimesAfter(locked, activity, now);
  if (Object.keys(times).length === 0 && Object.keys(extra).length === 0) {
    return;
  }
  await updateCase(workspaceId, locked.id, { ...extra, ...times }, db);
}

/** Who may be assigned cases: members whose role can work cases. */
export function canWorkCases(role: Parameters<typeof can>[0]) {
  return can(role, "cases.manage");
}

/**
 * The queue's round-robin pick for a new case, or null when the queue
 * doesn't auto-assign or none of its teams' members can work cases.
 * Locks the queue so two new cases don't get the same turn.
 */
async function queueForNewCase(db: Db, workspaceId: string, queueId: string) {
  const queue = await lockQueue(workspaceId, queueId, db);
  if (!queue) throw new UserError("That queue no longer exists.", "queueId");
  if (!queue.autoAssign) return { assignee: null };
  const members = await listQueueTeamMembers(workspaceId, queueId, db);
  const next = nextRoundRobin(
    members.filter((m) => canWorkCases(m.role)).map((m) => m.userId),
    queue.lastAssignedUserId,
  );
  if (next) await setQueueLastAssigned(workspaceId, queueId, next, db);
  return { assignee: next };
}

/**
 * Creates a case from messages; the first is the anchor (the doc's
 * is_anchor). In a queue that auto-assigns, the case goes to the next
 * member of the queue's teams.
 */
export async function createCase(
  db: Db,
  actor: Actor,
  input: {
    type: CaseType | null;
    priority: CasePriority;
    groupId: string | null;
    queueId: string | null;
    messages: { messageId: string; direction: CaseMessageDirection }[];
  },
  now: Date,
) {
  if (
    input.groupId &&
    !(await findGroup(actor.workspaceId, input.groupId, db))
  ) {
    throw new UserError("That group no longer exists.", "groupId");
  }
  const { assignee } = input.queueId
    ? await queueForNewCase(db, actor.workspaceId, input.queueId)
    : { assignee: null };
  const created = await db.case.create({
    data: {
      workspaceId: actor.workspaceId,
      groupId: input.groupId,
      queueId: input.queueId,
      type: input.type,
      priority: input.priority,
      createdById: actor.userId,
      ...initialCaseTimes(now),
      ...(assignee ? { assignedById: null, assignedByRule: true } : {}),
      messages: {
        // The workspace comes from the case (composite foreign key).
        create: input.messages.map((m, i) => ({
          messageId: m.messageId,
          direction: m.direction,
          isAnchor: i === 0,
        })),
      },
    },
    select: { id: true },
  });
  if (assignee) {
    await setCaseAssignees(actor.workspaceId, created.id, [assignee], db);
  }
  await recordCaseEvents(
    actor.workspaceId,
    [
      {
        caseId: created.id,
        actorId: actor.userId,
        type: "CREATED",
        data: {
          messages: input.messages.length,
          type: input.type,
          priority: input.priority,
          queueId: input.queueId,
        },
        createdAt: now,
      },
      ...(assignee
        ? [
            {
              caseId: created.id,
              actorId: null,
              byRule: true,
              type: "ASSIGNED" as const,
              data: { from: [], to: [assignee], rule: "round_robin" },
              createdAt: now,
            },
          ]
        : []),
    ],
    db,
  );
  await audit(
    db,
    actor,
    "case.created",
    { type: "case", id: created.id },
    {
      messages: input.messages.length,
      type: input.type,
      priority: input.priority,
      queueId: input.queueId,
      ...(assignee ? { assignedTo: assignee, rule: "round_robin" } : {}),
    },
  );
  return { caseId: created.id, assignee };
}

/**
 * Adds messages to a case by hand (inbox "Add to case"): a new social
 * message activity, so latest_activity_time moves and updated_time
 * doesn't.
 */
export async function addMessagesToCaseByUser(
  db: Db,
  actor: Actor,
  caseId: string,
  messages: { messageId: string; direction: CaseMessageDirection }[],
  now: Date,
) {
  const locked = await lockCaseOrFail(db, actor.workspaceId, caseId);
  if (locked.status === "CLOSED") {
    throw new UserError("That case is closed.", "caseId");
  }
  const added = await linkMessagesToCase(
    actor.workspaceId,
    caseId,
    messages,
    db,
  );
  await touchCase(
    db,
    actor.workspaceId,
    locked,
    { kind: "message", at: now },
    now,
  );
  await recordCaseEvents(
    actor.workspaceId,
    [
      {
        caseId,
        actorId: actor.userId,
        type: "MESSAGES_ADDED",
        data: { count: added },
        createdAt: now,
      },
    ],
    db,
  );
  return added;
}

/**
 * A reply sent from the app to a message in a case joins that case with
 * direction SENT (the doc's case_message_direction).
 */
export async function linkSentReply(
  db: Db,
  workspaceId: string,
  parentMessageId: string,
  replyId: string,
  sentAt: Date,
): Promise<string | null> {
  const caseId = (
    await findCaseIdsForMessages(workspaceId, [parentMessageId], db)
  ).get(parentMessageId);
  if (!caseId) return null;
  const locked = await lockCaseOrFail(db, workspaceId, caseId);
  await linkMessagesToCase(
    workspaceId,
    caseId,
    [{ messageId: replyId, direction: "SENT" }],
    db,
  );
  await touchCase(
    db,
    workspaceId,
    locked,
    { kind: "message", at: sentAt },
    sentAt,
  );
  return caseId;
}

/**
 * Newly synced messages that reply to a message in a case join it with
 * direction RECEIVED (or SENT when the profile itself wrote them), in
 * thread order, so replies to those replies follow. latest_activity_time
 * moves to the newest message's time; updated_time doesn't.
 */
export async function linkSyncedReplies(
  db: Db,
  workspaceId: string,
  messages: {
    id: string;
    parentMessageId: string | null;
    createdTime: Date;
    sentByProfile: boolean;
  }[],
  now: Date,
): Promise<number> {
  const replies = messages.filter((m) => m.parentMessageId);
  if (replies.length === 0) return 0;
  const caseOf = await findCaseIdsForMessages(
    workspaceId,
    [...new Set(replies.map((m) => m.parentMessageId!))],
    db,
  );
  const byCase = new Map<string, typeof replies>();
  // Up to 10 levels: a reply to a new reply joins its parent's case.
  for (let depth = 0; depth < 10; depth++) {
    let changed = false;
    for (const m of replies) {
      if (caseOf.has(m.id)) continue;
      const caseId = caseOf.get(m.parentMessageId!);
      if (!caseId) continue;
      caseOf.set(m.id, caseId);
      byCase.set(caseId, [...(byCase.get(caseId) ?? []), m]);
      changed = true;
    }
    if (!changed) break;
  }
  let linked = 0;
  // Lock in a fixed order so concurrent syncs can't deadlock.
  for (const caseId of [...byCase.keys()].sort()) {
    const rows = byCase.get(caseId)!;
    const locked = await lockCase(workspaceId, caseId, db);
    if (!locked) continue;
    linked += await linkMessagesToCase(
      workspaceId,
      caseId,
      rows.map((m) => ({
        messageId: m.id,
        direction: m.sentByProfile ? "SENT" : "RECEIVED",
      })),
      db,
    );
    const newest = rows.reduce(
      (a, m) => (m.createdTime > a ? m.createdTime : a),
      rows[0]!.createdTime,
    );
    await touchCase(
      db,
      workspaceId,
      locked,
      { kind: "message", at: newest },
      now,
    );
  }
  return linked;
}
