"use server";

import {
  addToCaseSchema,
  completeMessagesSchema,
  createCaseSchema,
  messageIdSchema,
  replySchema,
  tagMessagesSchema,
  untagMessageSchema,
} from "@/lib/inbox/schemas";
import { workspaceAction } from "@/server/actions";
import { actorFrom } from "@/server/services/actor";
import {
  addMessagesToExistingCase,
  completeMessages,
  createCaseFromMessages,
  likeMessage,
  replyToMessage,
  tagMessages,
  untagMessage,
} from "@/server/services/inbox/actions";

// Viewers can read the inbox but not act: replying, liking, tagging and
// completing need "inbox.manage", cases need "cases.manage" (members and
// up), checked on the server.

export async function replyAction(input: unknown) {
  return workspaceAction("inbox.manage", replySchema, input, (ctx, data) =>
    replyToMessage(actorFrom(ctx), data),
  );
}

export async function likeAction(input: unknown) {
  return workspaceAction("inbox.manage", messageIdSchema, input, (ctx, data) =>
    likeMessage(actorFrom(ctx), data),
  );
}

export async function tagMessagesAction(input: unknown) {
  return workspaceAction(
    "inbox.manage",
    tagMessagesSchema,
    input,
    (ctx, data) => tagMessages(actorFrom(ctx), data),
  );
}

export async function untagMessageAction(input: unknown) {
  return workspaceAction(
    "inbox.manage",
    untagMessageSchema,
    input,
    (ctx, data) => untagMessage(actorFrom(ctx), data),
  );
}

export async function completeMessagesAction(input: unknown) {
  return workspaceAction(
    "inbox.manage",
    completeMessagesSchema,
    input,
    (ctx, data) => completeMessages(actorFrom(ctx), data),
  );
}

export async function createCaseAction(input: unknown) {
  return workspaceAction("cases.manage", createCaseSchema, input, (ctx, data) =>
    createCaseFromMessages(actorFrom(ctx), data),
  );
}

export async function addToCaseAction(input: unknown) {
  return workspaceAction("cases.manage", addToCaseSchema, input, (ctx, data) =>
    addMessagesToExistingCase(actorFrom(ctx), data),
  );
}
