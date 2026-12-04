import "server-only";

import type { TagType } from "@/lib/settings/schemas";

import { type Db, resolveDb } from "./db";

export interface TagData {
  text: string;
  type: TagType;
  anyGroup: boolean;
  groupIds: string[];
}

const tagSelect = {
  id: true,
  text: true,
  type: true,
  active: true,
  anyGroup: true,
  groups: { select: { groupId: true } },
} as const;

/** All tags, active and archived (as the reference doc's tag list). */
export async function listTags(workspaceId: string, db?: Db) {
  return resolveDb(db).tag.findMany({
    where: { workspaceId },
    orderBy: [{ active: "desc" }, { text: "asc" }],
    select: tagSelect,
  });
}

export async function findTag(workspaceId: string, tagId: string, db?: Db) {
  return resolveDb(db).tag.findFirst({
    where: { workspaceId, id: tagId },
    select: tagSelect,
  });
}

async function replaceTagGroups(
  workspaceId: string,
  tagId: string,
  groupIds: string[],
  db: Db,
) {
  await db.tagGroup.deleteMany({ where: { workspaceId, tagId } });
  if (groupIds.length > 0) {
    await db.tagGroup.createMany({
      data: groupIds.map((groupId) => ({ workspaceId, tagId, groupId })),
    });
  }
}

/** Callers check that groupIds belong to the workspace first. */
export async function createTag(workspaceId: string, data: TagData, db?: Db) {
  const client = resolveDb(db);
  const tag = await client.tag.create({
    data: {
      workspaceId,
      text: data.text,
      type: data.type,
      anyGroup: data.anyGroup,
    },
    select: { id: true },
  });
  await replaceTagGroups(workspaceId, tag.id, data.groupIds, client);
  return tag;
}

export async function updateTag(
  workspaceId: string,
  tagId: string,
  data: TagData,
  db?: Db,
): Promise<number> {
  const client = resolveDb(db);
  const { count } = await client.tag.updateMany({
    where: { workspaceId, id: tagId },
    data: { text: data.text, type: data.type, anyGroup: data.anyGroup },
  });
  if (count > 0) {
    await replaceTagGroups(workspaceId, tagId, data.groupIds, client);
  }
  return count;
}

/** active = false archives the tag; true restores it. */
export async function setTagActive(
  workspaceId: string,
  tagId: string,
  active: boolean,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).tag.updateMany({
    where: { workspaceId, id: tagId },
    data: { active },
  });
  return count;
}

/** Permanent: removes the tag from every post, message and case. */
export async function deleteTag(
  workspaceId: string,
  tagId: string,
  db?: Db,
): Promise<number> {
  const { count } = await resolveDb(db).tag.deleteMany({
    where: { workspaceId, id: tagId },
  });
  return count;
}
