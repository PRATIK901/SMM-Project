import "server-only";

import { UserError } from "@/server/user-error";
import { getDb } from "@/server/db";
import type { Db } from "@/server/repositories/db";
import { countMembers } from "@/server/repositories/memberships";
import {
  createTeam,
  deleteTeam,
  findTeam,
  listTeamMemberIds,
  setTeamMembers,
  updateTeam,
} from "@/server/repositories/teams";

import { type Actor, audit } from "../actor";

const NOT_FOUND = "That team no longer exists.";

export interface TeamInput {
  name: string;
  description: string | null;
  memberIds: string[];
}

async function checkMembers(actor: Actor, userIds: string[], db: Db) {
  const unique = [...new Set(userIds)];
  if ((await countMembers(actor.workspaceId, unique, db)) !== unique.length) {
    throw new UserError(
      "Only members of this workspace can be added to a team.",
      "memberIds",
    );
  }
  return unique;
}

export async function createWorkspaceTeam(actor: Actor, input: TeamInput) {
  return getDb().$transaction(async (tx) => {
    const memberIds = await checkMembers(actor, input.memberIds, tx);
    const team = await createTeam(
      actor.workspaceId,
      { name: input.name, description: input.description },
      tx,
    );
    await setTeamMembers(actor.workspaceId, team.id, memberIds, tx);
    await audit(
      tx,
      actor,
      "team.created",
      { type: "team", id: team.id },
      { name: team.name, members: memberIds.length },
    );
    return team;
  });
}

export async function updateWorkspaceTeam(
  actor: Actor,
  input: TeamInput & { id: string },
) {
  await getDb().$transaction(async (tx) => {
    const team = await findTeam(actor.workspaceId, input.id, tx);
    if (!team) throw new UserError(NOT_FOUND);
    const memberIds = await checkMembers(actor, input.memberIds, tx);
    await updateTeam(
      actor.workspaceId,
      input.id,
      { name: input.name, description: input.description },
      tx,
    );
    await audit(
      tx,
      actor,
      "team.updated",
      { type: "team", id: team.id },
      { name: input.name },
    );

    const before = new Set(
      await listTeamMemberIds(actor.workspaceId, input.id, tx),
    );
    const added = memberIds.filter((id) => !before.has(id));
    const removed = [...before].filter((id) => !memberIds.includes(id));
    if (added.length > 0 || removed.length > 0) {
      await setTeamMembers(actor.workspaceId, input.id, memberIds, tx);
      await audit(
        tx,
        actor,
        "team.members_updated",
        { type: "team", id: team.id },
        { name: input.name, added: added.length, removed: removed.length },
      );
    }
  });
}

export async function deleteWorkspaceTeam(actor: Actor, input: { id: string }) {
  await getDb().$transaction(async (tx) => {
    const team = await findTeam(actor.workspaceId, input.id, tx);
    if (!team) throw new UserError(NOT_FOUND);
    await deleteTeam(actor.workspaceId, input.id, tx);
    await audit(
      tx,
      actor,
      "team.deleted",
      { type: "team", id: team.id },
      {
        name: team.name,
      },
    );
  });
}
