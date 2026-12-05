import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type {
  CaseEventType,
  CasePriority,
  CaseStatus,
  CaseType,
} from "@/generated/prisma/enums";
import { getDb } from "@/server/db";
import {
  addCaseTag,
  createCaseComment,
  findMembersByUserIds,
  findQueueForCase,
  findTagForCase,
  listCaseAssigneeIds,
  recordCaseEvents,
  removeCaseTag,
  setCaseAssignees,
} from "@/server/repositories/cases";
import { UserError } from "@/server/user-error";

import { type Actor, audit } from "../actor";
import { canWorkCases, lockCaseOrFail, touchCase } from "./core";

/**
 * Changes on the case page. Each runs in one transaction on a locked case
 * row, writes a CaseEvent (the case's history) and an audit entry, and
 * applies the doc's time rules: metadata changes (status, priority, type,
 * queue, assignees, tags) move updated_time and latest_activity_time;
 * comments move latest_activity_time only. Closing sets last_closed_time.
 * A change to the value a field already has changes nothing.
 */

const TX = { timeout: 20_000, maxWait: 10_000 };

/** Changes status, priority, type and/or queue. */
export async function updateCaseFields(
  actor: Actor,
  input: {
    caseId: string;
    status?: CaseStatus;
    priority?: CasePriority;
    type?: CaseType | null;
    queueId?: string | null;
  },
  now = new Date(),
) {
  return getDb().$transaction(async (tx) => {
    const locked = await lockCaseOrFail(tx, actor.workspaceId, input.caseId);
    const current = await tx.case.findFirstOrThrow({
      where: { workspaceId: actor.workspaceId, id: input.caseId },
      select: { status: true, priority: true, type: true, queueId: true },
    });
    if (input.queueId) {
      const queue = await findQueueForCase(
        actor.workspaceId,
        input.queueId,
        tx,
      );
      if (!queue)
        throw new UserError("That queue no longer exists.", "queueId");
    }

    const changes: Prisma.CaseUncheckedUpdateManyInput = {};
    const events: {
      field: string;
      type: CaseEventType;
      data: Prisma.InputJsonValue;
    }[] = [];
    const fields = [
      ["status", "STATUS_CHANGED"],
      ["priority", "PRIORITY_CHANGED"],
      ["type", "TYPE_CHANGED"],
      ["queueId", "QUEUE_CHANGED"],
    ] as const;
    for (const [field, type] of fields) {
      const next = input[field];
      if (next === undefined || next === current[field]) continue;
      (changes as Record<string, unknown>)[field] = next;
      events.push({ field, type, data: { from: current[field], to: next } });
    }
    if (events.length === 0) return { changed: false };

    const closed = input.status === "CLOSED" && current.status !== "CLOSED";
    await touchCase(
      tx,
      actor.workspaceId,
      locked,
      { kind: "metadata", closed },
      now,
      changes,
    );
    await recordCaseEvents(
      actor.workspaceId,
      events.map((e) => ({
        caseId: input.caseId,
        actorId: actor.userId,
        type: e.type,
        data: e.data,
        createdAt: now,
      })),
      tx,
    );
    await audit(
      tx,
      actor,
      "case.updated",
      { type: "case", id: input.caseId },
      Object.fromEntries(events.map((e) => [e.field, e.data])),
    );
    return { changed: true };
  }, TX);
}

/**
 * Replaces the assignees (the doc's assigned_to); the actor becomes
 * assigned_by. Only members whose role can work cases may be assigned.
 */
export async function assignCase(
  actor: Actor,
  input: { caseId: string; userIds: string[] },
  now = new Date(),
) {
  const userIds = [...new Set(input.userIds)].sort();
  return getDb().$transaction(async (tx) => {
    const locked = await lockCaseOrFail(tx, actor.workspaceId, input.caseId);
    const members = await findMembersByUserIds(actor.workspaceId, userIds, tx);
    if (members.length !== userIds.length) {
      throw new UserError(
        "Some of these people are no longer in the workspace.",
        "userIds",
      );
    }
    if (members.some((m) => !canWorkCases(m.role))) {
      throw new UserError("Viewers can't be assigned cases.", "userIds");
    }
    const before = await listCaseAssigneeIds(
      actor.workspaceId,
      input.caseId,
      tx,
    );
    if (before.join() === userIds.join()) return { changed: false };

    await setCaseAssignees(actor.workspaceId, input.caseId, userIds, tx);
    await touchCase(tx, actor.workspaceId, locked, { kind: "metadata" }, now, {
      assignedById: actor.userId,
      assignedByRule: false,
    });
    await recordCaseEvents(
      actor.workspaceId,
      [
        {
          caseId: input.caseId,
          actorId: actor.userId,
          type: "ASSIGNED",
          data: { from: before, to: userIds },
          createdAt: now,
        },
      ],
      tx,
    );
    await audit(
      tx,
      actor,
      "case.assigned",
      { type: "case", id: input.caseId },
      { from: before, to: userIds },
    );
    return { changed: true };
  }, TX);
}

/**
 * Tags a case (the doc's tags[]: tag_id, updated_by, updated_time). The
 * tag must be active and, for a case in a group, allowed in that group.
 */
export async function tagCase(
  actor: Actor,
  input: { caseId: string; tagId: string },
  now = new Date(),
) {
  return getDb().$transaction(async (tx) => {
    const locked = await lockCaseOrFail(tx, actor.workspaceId, input.caseId);
    const tag = await findTagForCase(actor.workspaceId, input.tagId, tx);
    if (!tag?.active) throw new UserError("That tag isn't available.");
    if (
      locked.groupId &&
      !tag.anyGroup &&
      !tag.groups.some((g) => g.groupId === locked.groupId)
    ) {
      throw new UserError(`"${tag.text}" can't be used in this case's group.`);
    }
    const added = await addCaseTag(
      actor.workspaceId,
      input.caseId,
      tag.id,
      actor.userId,
      now,
      tx,
    );
    if (added === 0) return { changed: false };
    await touchCase(tx, actor.workspaceId, locked, { kind: "metadata" }, now);
    await recordCaseEvents(
      actor.workspaceId,
      [
        {
          caseId: input.caseId,
          actorId: actor.userId,
          type: "TAG_ADDED",
          data: { tagId: tag.id, text: tag.text },
          createdAt: now,
        },
      ],
      tx,
    );
    await audit(
      tx,
      actor,
      "case.tagged",
      { type: "case", id: input.caseId },
      { tagId: tag.id, text: tag.text },
    );
    return { changed: true };
  }, TX);
}

export async function untagCase(
  actor: Actor,
  input: { caseId: string; tagId: string },
  now = new Date(),
) {
  return getDb().$transaction(async (tx) => {
    const locked = await lockCaseOrFail(tx, actor.workspaceId, input.caseId);
    const tag = await findTagForCase(actor.workspaceId, input.tagId, tx);
    const removed = await removeCaseTag(
      actor.workspaceId,
      input.caseId,
      input.tagId,
      tx,
    );
    if (removed === 0) throw new UserError("That tag isn't on this case.");
    await touchCase(tx, actor.workspaceId, locked, { kind: "metadata" }, now);
    await recordCaseEvents(
      actor.workspaceId,
      [
        {
          caseId: input.caseId,
          actorId: actor.userId,
          type: "TAG_REMOVED",
          data: { tagId: input.tagId, text: tag?.text ?? null },
          createdAt: now,
        },
      ],
      tx,
    );
    await audit(
      tx,
      actor,
      "case.untagged",
      { type: "case", id: input.caseId },
      { tagId: input.tagId, text: tag?.text ?? null },
    );
  }, TX);
}

/**
 * Adds an internal comment. The doc: comments count for
 * latest_activity_time but not updated_time.
 */
export async function commentOnCase(
  actor: Actor,
  input: { caseId: string; body: string },
  now = new Date(),
) {
  return getDb().$transaction(async (tx) => {
    const locked = await lockCaseOrFail(tx, actor.workspaceId, input.caseId);
    const comment = await createCaseComment(
      actor.workspaceId,
      { caseId: input.caseId, authorId: actor.userId, body: input.body, now },
      tx,
    );
    await touchCase(tx, actor.workspaceId, locked, { kind: "comment" }, now);
    await audit(
      tx,
      actor,
      "case.commented",
      { type: "case", id: input.caseId },
      { commentId: comment.id, length: input.body.length },
    );
    return { commentId: comment.id };
  }, TX);
}
