import "server-only";

import type { MessageActionType } from "@/generated/prisma/enums";
import type { AuditAction } from "@/lib/audit/actions";
import { replyPostTypeFor } from "@/providers/networks";
import { getDb } from "@/server/db";
import { recordAuditLogs } from "@/server/repositories/audit-logs";
import type { Db } from "@/server/repositories/db";
import {
  addMessagesToCase,
  addMessageTags,
  createCaseWithMessages,
  findCaseForInbox,
  findMessagesForActions,
  findUsableTags,
  type MessageForAction,
  recordMessageActions,
  removeMessageTag,
  touchMessages,
} from "@/server/repositories/inbox";
import { createMessage } from "@/server/repositories/messages";
import { findProfileForProvider } from "@/server/repositories/social-profiles";
import { findGroup } from "@/server/repositories/groups";
import { UserError } from "@/server/user-error";

import { type Actor, audit } from "../actor";
import { providerFor } from "../profiles/provider-context";
import { tagAllowedFor } from "./view";

/**
 * Inbox actions. Each one writes a MessageAction per message (REPLY, LIKE,
 * TAG, COMPLETE, or the app's CASE) and an audit entry per message, in one
 * transaction, and bumps the messages' updatedAt so other open inboxes
 * update live. Network calls (reply, like) go through the profile's
 * provider and happen before the transaction.
 */

/**
 * Bulk actions touch up to 100 messages over a remote connection; Prisma's
 * default 5 s interactive-transaction limit is too tight under load.
 */
const TX = { timeout: 20_000, maxWait: 10_000 };

async function loadMessages(actor: Actor, messageIds: string[], db?: Db) {
  const unique = [...new Set(messageIds)];
  const messages = await findMessagesForActions(actor.workspaceId, unique, db);
  if (messages.length !== unique.length) {
    throw new UserError("Some of these messages no longer exist.");
  }
  return messages;
}

async function recordAndAudit(
  db: Db,
  actor: Actor,
  now: Date,
  entries: {
    messageId: string;
    type: MessageActionType;
    audit: AuditAction;
    metadata?: Record<string, string | string[] | null>;
  }[],
) {
  await recordMessageActions(
    actor.workspaceId,
    entries.map((e) => ({
      messageId: e.messageId,
      type: e.type,
      actorId: actor.userId,
      actionTime: now,
    })),
    db,
  );
  await recordAuditLogs(
    entries.map((e) => ({
      workspaceId: actor.workspaceId,
      actorId: actor.userId,
      action: e.audit,
      entityType: "message",
      entityId: e.messageId,
      metadata: e.metadata,
    })),
    db,
  );
  await touchMessages(
    actor.workspaceId,
    entries.map((e) => e.messageId),
    now,
    db,
  );
}

async function connectedProvider(actor: Actor, profileId: string) {
  const profile = await findProfileForProvider(actor.workspaceId, profileId);
  if (!profile) throw new UserError("This message's profile no longer exists.");
  if (profile.connectionStatus !== "CONNECTED") {
    throw new UserError("Reconnect this profile first.");
  }
  try {
    return { profile, ...providerFor(profile) };
  } catch {
    throw new UserError("This profile's network adapter isn't available.");
  }
}

function networkError(what: string, error: unknown): UserError {
  const reason = error instanceof Error ? error.message : String(error);
  return new UserError(`Couldn't ${what}: ${reason}`);
}

/** Replies through the network, stores the reply in the thread. */
export async function replyToMessage(
  actor: Actor,
  input: { messageId: string; text: string },
  now = new Date(),
) {
  const [message] = await loadMessages(actor, [input.messageId]);
  const { profile, provider, context } = await connectedProvider(
    actor,
    message!.profileId,
  );
  if (!provider.capabilities(profile.networkType).sendReply) {
    throw new UserError("This network doesn't support replies here.");
  }
  if (!replyPostTypeFor(message!.postType)) {
    throw new UserError("This kind of message can't be replied to.");
  }

  let sent;
  try {
    sent = await provider.sendReply(context, {
      parentGuid: message!.guid,
      parentPostType: message!.postType,
      text: input.text,
    });
  } catch (error) {
    throw networkError("send the reply", error);
  }

  return getDb().$transaction(async (tx) => {
    const reply = await createMessage(
      actor.workspaceId,
      { id: profile.id, networkType: profile.networkType },
      { ...sent, parentGuid: sent.parentGuid ?? message!.guid },
      { sentById: actor.userId },
      tx,
    );
    await recordAndAudit(tx, actor, now, [
      {
        messageId: message!.id,
        type: "REPLY",
        audit: "message.replied",
        metadata: { replyId: reply.id },
      },
    ]);
    return { replyId: reply.id };
  }, TX);
}

/** Likes through the network (only where the provider supports it). */
export async function likeMessage(
  actor: Actor,
  input: { messageId: string },
  now = new Date(),
) {
  const [message] = await loadMessages(actor, [input.messageId]);
  if (message!.actions.some((a) => a.type === "LIKE")) {
    throw new UserError("This message is already liked.");
  }
  const { profile, provider, context } = await connectedProvider(
    actor,
    message!.profileId,
  );
  if (!provider.capabilities(profile.networkType).likeMessage) {
    throw new UserError("This network doesn't support likes.");
  }
  try {
    await provider.likeMessage(context, {
      guid: message!.guid,
      postType: message!.postType,
    });
  } catch (error) {
    throw networkError("like the message", error);
  }
  await getDb().$transaction(
    (tx) =>
      recordAndAudit(tx, actor, now, [
        { messageId: message!.id, type: "LIKE", audit: "message.liked" },
      ]),
    TX,
  );
}

/**
 * Adds tags to messages. Tags must be active and allowed for each
 * message's profile (any group, or one of the profile's groups). A message
 * that already has every tag gets no new action.
 */
export async function tagMessages(
  actor: Actor,
  input: { messageIds: string[]; tagIds: string[] },
  now = new Date(),
) {
  return getDb().$transaction(async (tx) => {
    const messages = await loadMessages(actor, input.messageIds, tx);
    const tagIds = [...new Set(input.tagIds)];
    const tags = await findUsableTags(actor.workspaceId, tagIds, tx);
    if (tags.length !== tagIds.length) {
      throw new UserError("Some of these tags don't exist or are archived.");
    }
    for (const message of messages) {
      const groups = message.profile.groups.map((g) => g.groupId);
      const blocked = tags.find((t) => !tagAllowedFor(t, groups));
      if (blocked) {
        throw new UserError(
          `“${blocked.text}” can't be used on messages from ${message.profile.name}.`,
        );
      }
    }
    const pairs = messages.flatMap((m) => {
      const has = new Set(m.tags.map((t) => t.tagId));
      return tagIds
        .filter((tagId) => !has.has(tagId))
        .map((tagId) => ({ messageId: m.id, tagId }));
    });
    await addMessageTags(actor.workspaceId, pairs, tx);
    const tagged = [...new Set(pairs.map((p) => p.messageId))];
    await recordAndAudit(
      tx,
      actor,
      now,
      tagged.map((messageId) => ({
        messageId,
        type: "TAG" as const,
        audit: "message.tagged" as const,
        metadata: {
          tags: tags
            .filter((t) =>
              pairs.some((p) => p.messageId === messageId && p.tagId === t.id),
            )
            .map((t) => t.text),
        },
      })),
    );
    return { tagged: tagged.length };
  }, TX);
}

/**
 * Removes a tag. Not one of the doc's actions, so it writes no
 * MessageAction; it is audited.
 */
export async function untagMessage(
  actor: Actor,
  input: { messageId: string; tagId: string },
  now = new Date(),
) {
  await getDb().$transaction(async (tx) => {
    await loadMessages(actor, [input.messageId], tx);
    const removed = await removeMessageTag(
      actor.workspaceId,
      input.messageId,
      input.tagId,
      tx,
    );
    if (removed === 0) throw new UserError("That tag isn't on this message.");
    await audit(
      tx,
      actor,
      "message.untagged",
      { type: "message", id: input.messageId },
      { tagId: input.tagId },
    );
    await touchMessages(actor.workspaceId, [input.messageId], now, tx);
  }, TX);
}

/** Marks messages complete; ones already complete are skipped. */
export async function completeMessages(
  actor: Actor,
  input: { messageIds: string[] },
  now = new Date(),
) {
  return getDb().$transaction(async (tx) => {
    const messages = await loadMessages(actor, input.messageIds, tx);
    const open = messages.filter(
      (m) => !m.actions.some((a) => a.type === "COMPLETE"),
    );
    await recordAndAudit(
      tx,
      actor,
      now,
      open.map((m) => ({
        messageId: m.id,
        type: "COMPLETE" as const,
        audit: "message.completed" as const,
      })),
    );
    return { completed: open.length };
  }, TX);
}

/**
 * A message's direction in a case: SENT when a team member sent it from
 * the app (or it was published by the app), otherwise RECEIVED.
 */
function directionOf(m: MessageForAction): "RECEIVED" | "SENT" {
  return m.sentById || m.publishingPostId ? "SENT" : "RECEIVED";
}

function assertNotInCase(messages: MessageForAction[]) {
  const inCase = messages.filter((m) => m.caseLink);
  if (inCase.length > 0) {
    throw new UserError(
      inCase.length === 1 && messages.length === 1
        ? "This message is already in a case."
        : `${inCase.length} of these messages are already in a case.`,
    );
  }
}

/** Creates a case from messages (the first one selected is its anchor). */
export async function createCaseFromMessages(
  actor: Actor,
  input: {
    messageIds: string[];
    type: "GENERAL" | "SUPPORT" | "LEAD" | "QUESTION" | "FEEDBACK" | null;
    priority: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "UNDEFINED";
    groupId: string | null;
  },
  now = new Date(),
) {
  return getDb().$transaction(async (tx) => {
    const found = await loadMessages(actor, input.messageIds, tx);
    // Keep the order the user selected them in.
    const messages = [...new Set(input.messageIds)].map((id) =>
      found.find((m) => m.id === id)!,
    );
    assertNotInCase(messages);
    if (
      input.groupId &&
      !(await findGroup(actor.workspaceId, input.groupId, tx))
    ) {
      throw new UserError("That group no longer exists.", "groupId");
    }
    const created = await createCaseWithMessages(
      actor.workspaceId,
      {
        groupId: input.groupId,
        type: input.type,
        priority: input.priority,
        createdById: actor.userId,
        now,
        messages: messages.map((m) => ({
          messageId: m.id,
          direction: directionOf(m),
        })),
      },
      tx,
    );
    await audit(
      tx,
      actor,
      "case.created",
      { type: "case", id: created.id },
      {
        messages: messages.length,
        type: input.type,
        priority: input.priority,
      },
    );
    await recordAndAudit(
      tx,
      actor,
      now,
      messages.map((m) => ({
        messageId: m.id,
        type: "CASE" as const,
        audit: "message.added_to_case" as const,
        metadata: { caseId: created.id },
      })),
    );
    return { caseId: created.id };
  }, TX);
}

/** Adds messages to an open case. */
export async function addMessagesToExistingCase(
  actor: Actor,
  input: { messageIds: string[]; caseId: string },
  now = new Date(),
) {
  return getDb().$transaction(async (tx) => {
    const messages = await loadMessages(actor, input.messageIds, tx);
    assertNotInCase(messages);
    const target = await findCaseForInbox(actor.workspaceId, input.caseId, tx);
    if (!target) throw new UserError("That case no longer exists.", "caseId");
    if (target.status === "CLOSED") {
      throw new UserError("That case is closed.", "caseId");
    }
    await addMessagesToCase(
      actor.workspaceId,
      target.id,
      messages.map((m) => ({ messageId: m.id, direction: directionOf(m) })),
      now,
      tx,
    );
    await recordAndAudit(
      tx,
      actor,
      now,
      messages.map((m) => ({
        messageId: m.id,
        type: "CASE" as const,
        audit: "message.added_to_case" as const,
        metadata: { caseId: target.id },
      })),
    );
    return { caseId: target.id, added: messages.length };
  }, TX);
}
