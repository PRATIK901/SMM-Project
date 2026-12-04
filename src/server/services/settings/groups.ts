import "server-only";

import { UserError } from "@/server/user-error";
import { getDb } from "@/server/db";
import {
  createGroup,
  deleteGroup,
  findGroup,
  groupUsage,
  renameGroup,
  setGroupProfiles,
} from "@/server/repositories/groups";
import { countProfiles } from "@/server/repositories/social-profiles";

import { type Actor, audit } from "../actor";

const NOT_FOUND = "That group no longer exists.";

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export async function createWorkspaceGroup(
  actor: Actor,
  input: { name: string },
) {
  return getDb().$transaction(async (tx) => {
    const group = await createGroup(actor.workspaceId, input, tx);
    await audit(
      tx,
      actor,
      "group.created",
      { type: "group", id: group.id },
      {
        name: group.name,
      },
    );
    return group;
  });
}

export async function renameWorkspaceGroup(
  actor: Actor,
  input: { id: string; name: string },
) {
  await getDb().$transaction(async (tx) => {
    const group = await findGroup(actor.workspaceId, input.id, tx);
    if (!group) throw new UserError(NOT_FOUND);
    if (group.name === input.name) return;
    await renameGroup(actor.workspaceId, input.id, input.name, tx);
    await audit(
      tx,
      actor,
      "group.renamed",
      { type: "group", id: group.id },
      { from: group.name, to: input.name },
    );
  });
}

/**
 * Deletes an empty group. A group that still has posts, listening topics or
 * cases is refused (deleting it would delete or orphan them).
 */
export async function deleteWorkspaceGroup(
  actor: Actor,
  input: { id: string },
) {
  await getDb().$transaction(async (tx) => {
    const group = await findGroup(actor.workspaceId, input.id, tx);
    if (!group) throw new UserError(NOT_FOUND);
    const usage = await groupUsage(actor.workspaceId, input.id, tx);
    const inUse = [
      usage.posts && plural(usage.posts, "post"),
      usage.topics && plural(usage.topics, "listening topic"),
      usage.cases && plural(usage.cases, "case"),
    ].filter(Boolean);
    if (inUse.length > 0) {
      throw new UserError(
        `"${group.name}" still has ${inUse.join(", ")}. Move or delete them first.`,
      );
    }
    await deleteGroup(actor.workspaceId, input.id, tx);
    await audit(
      tx,
      actor,
      "group.deleted",
      { type: "group", id: group.id },
      {
        name: group.name,
      },
    );
  });
}

export async function setWorkspaceGroupProfiles(
  actor: Actor,
  input: { id: string; profileIds: string[] },
) {
  const profileIds = [...new Set(input.profileIds)];
  await getDb().$transaction(async (tx) => {
    const group = await findGroup(actor.workspaceId, input.id, tx);
    if (!group) throw new UserError(NOT_FOUND);
    const found = await countProfiles(actor.workspaceId, profileIds, tx);
    if (found !== profileIds.length) {
      throw new UserError("Some of the selected profiles no longer exist.");
    }
    await setGroupProfiles(actor.workspaceId, input.id, profileIds, tx);
    await audit(
      tx,
      actor,
      "group.profiles_updated",
      { type: "group", id: group.id },
      { name: group.name, profiles: profileIds.length },
    );
  });
}
