"use server";

import { redirect } from "next/navigation";

import {
  topicIdSchema,
  topicSchema,
  updateTopicSchema,
} from "@/lib/listening/topic";
import { workspaceAction } from "@/server/actions";
import { actorFrom } from "@/server/services/actor";
import {
  createTopicForActor,
  deleteTopicForActor,
  updateTopicForActor,
} from "@/server/services/listening/topics";

// Everyone can read listening topics; creating, editing and deleting them
// needs "listening.manage" (members and up), checked on the server.

export async function createTopicAction(input: unknown) {
  return workspaceAction("listening.manage", topicSchema, input, (ctx, data) =>
    createTopicForActor(actorFrom(ctx), data),
  );
}

export async function updateTopicAction(input: unknown) {
  return workspaceAction(
    "listening.manage",
    updateTopicSchema,
    input,
    (ctx, data) => updateTopicForActor(actorFrom(ctx), data),
  );
}

export async function deleteTopicAction(input: unknown) {
  const result = await workspaceAction(
    "listening.manage",
    topicIdSchema,
    input,
    (ctx, data) => deleteTopicForActor(actorFrom(ctx), data.id),
  );
  if (result.ok) redirect("/app/listening");
  return result;
}
