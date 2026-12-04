import "server-only";

import { UserError } from "@/server/user-error";
import { getDb } from "@/server/db";
import type { Db } from "@/server/repositories/db";
import { countGroups } from "@/server/repositories/groups";
import {
  createTag,
  deleteTag,
  findTag,
  setTagActive,
  type TagData,
  updateTag,
} from "@/server/repositories/tags";

import { type Actor, audit } from "../actor";

const NOT_FOUND = "That tag no longer exists.";

async function checkGroups(actor: Actor, groupIds: string[], db: Db) {
  const unique = [...new Set(groupIds)];
  const found = await countGroups(actor.workspaceId, unique, db);
  if (found !== unique.length) {
    throw new UserError(
      "Some of the selected groups no longer exist.",
      "groupIds",
    );
  }
  return unique;
}

function summary(data: TagData) {
  return {
    text: data.text,
    type: data.type,
    anyGroup: data.anyGroup,
    groups: data.groupIds.length,
  };
}

export async function createWorkspaceTag(actor: Actor, input: TagData) {
  return getDb().$transaction(async (tx) => {
    const groupIds = await checkGroups(actor, input.groupIds, tx);
    const data = { ...input, groupIds };
    const tag = await createTag(actor.workspaceId, data, tx);
    await audit(
      tx,
      actor,
      "tag.created",
      { type: "tag", id: tag.id },
      summary(data),
    );
    return tag;
  });
}

export async function updateWorkspaceTag(
  actor: Actor,
  input: TagData & { id: string },
) {
  await getDb().$transaction(async (tx) => {
    const { id, ...rest } = input;
    if (!(await findTag(actor.workspaceId, id, tx))) {
      throw new UserError(NOT_FOUND);
    }
    const groupIds = await checkGroups(actor, rest.groupIds, tx);
    const data = { ...rest, groupIds };
    await updateTag(actor.workspaceId, id, data, tx);
    await audit(tx, actor, "tag.updated", { type: "tag", id }, summary(data));
  });
}

/** Archive (active = false) or restore (active = true). */
export async function setWorkspaceTagActive(
  actor: Actor,
  input: { id: string; active: boolean },
) {
  await getDb().$transaction(async (tx) => {
    const tag = await findTag(actor.workspaceId, input.id, tx);
    if (!tag) throw new UserError(NOT_FOUND);
    if (tag.active === input.active) return;
    await setTagActive(actor.workspaceId, input.id, input.active, tx);
    await audit(
      tx,
      actor,
      input.active ? "tag.restored" : "tag.archived",
      { type: "tag", id: tag.id },
      { text: tag.text },
    );
  });
}

/** Permanent, as in the reference doc: deleted tags are removed everywhere. */
export async function deleteWorkspaceTag(actor: Actor, input: { id: string }) {
  await getDb().$transaction(async (tx) => {
    const tag = await findTag(actor.workspaceId, input.id, tx);
    if (!tag) throw new UserError(NOT_FOUND);
    await deleteTag(actor.workspaceId, input.id, tx);
    await audit(
      tx,
      actor,
      "tag.deleted",
      { type: "tag", id: tag.id },
      {
        text: tag.text,
        type: tag.type,
      },
    );
  });
}
