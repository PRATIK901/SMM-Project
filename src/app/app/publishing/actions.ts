"use server";

import {
  deliveryIdSchema,
  postIdSchema,
  postInputSchema,
  rescheduleSchema,
} from "@/lib/publishing/schemas";
import { workspaceAction } from "@/server/actions";
import type { WorkspaceContext } from "@/server/auth/access";
import { actorFrom } from "@/server/services/actor";
import { sessionMediaStorage } from "@/server/services/media/storage";
import {
  deleteDelivery,
  deletePost,
  rescheduleDelivery,
  savePost,
} from "@/server/services/publishing/posts";

// Viewers can look at publishing but not change it: every action needs
// "publishing.manage" (members and up), checked on the server.

function context(ctx: WorkspaceContext) {
  return {
    timeZone: ctx.workspace.timezone,
    now: new Date(),
    // Publish now runs in the user's request, so media files are read with
    // their session (the bucket is private).
    readMedia: async (path: string) => (await sessionMediaStorage()).read(path),
  };
}

export async function savePostAction(input: unknown) {
  return workspaceAction(
    "publishing.manage",
    postInputSchema,
    input,
    (ctx, data) => savePost(actorFrom(ctx), data, context(ctx)),
  );
}

export async function rescheduleDeliveryAction(input: unknown) {
  return workspaceAction(
    "publishing.manage",
    rescheduleSchema,
    input,
    (ctx, data) => rescheduleDelivery(actorFrom(ctx), data, context(ctx)),
  );
}

export async function deleteDeliveryAction(input: unknown) {
  return workspaceAction(
    "publishing.manage",
    deliveryIdSchema,
    input,
    async (ctx, data) => {
      await deleteDelivery(actorFrom(ctx), data);
    },
  );
}

export async function deletePostAction(input: unknown) {
  return workspaceAction(
    "publishing.manage",
    postIdSchema,
    input,
    async (ctx, data) => {
      await deletePost(actorFrom(ctx), data);
    },
  );
}
