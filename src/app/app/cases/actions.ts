"use server";

import {
  assignCaseSchema,
  caseCommentSchema,
  caseTagSchema,
  updateCaseSchema,
} from "@/lib/cases/schemas";
import { workspaceAction } from "@/server/actions";
import { actorFrom } from "@/server/services/actor";
import {
  assignCase,
  commentOnCase,
  tagCase,
  untagCase,
  updateCaseFields,
} from "@/server/services/cases/manage";

// Viewers can read cases; changing them needs "cases.manage" (members and
// up), checked on the server. Replies from a case use the inbox's
// replyAction ("inbox.manage").

export async function updateCaseAction(input: unknown) {
  return workspaceAction("cases.manage", updateCaseSchema, input, (ctx, data) =>
    updateCaseFields(actorFrom(ctx), data),
  );
}

export async function assignCaseAction(input: unknown) {
  return workspaceAction("cases.manage", assignCaseSchema, input, (ctx, data) =>
    assignCase(actorFrom(ctx), data),
  );
}

export async function tagCaseAction(input: unknown) {
  return workspaceAction("cases.manage", caseTagSchema, input, (ctx, data) =>
    tagCase(actorFrom(ctx), data),
  );
}

export async function untagCaseAction(input: unknown) {
  return workspaceAction("cases.manage", caseTagSchema, input, (ctx, data) =>
    untagCase(actorFrom(ctx), data),
  );
}

export async function commentOnCaseAction(input: unknown) {
  return workspaceAction(
    "cases.manage",
    caseCommentSchema,
    input,
    (ctx, data) => commentOnCase(actorFrom(ctx), data),
  );
}
