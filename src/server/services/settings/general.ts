import "server-only";

import type { WorkspaceGeneralInput } from "@/lib/settings/schemas";
import { getDb } from "@/server/db";
import {
  findWorkspace,
  updateWorkspaceSettings,
} from "@/server/repositories/workspaces";

import { type Actor, audit } from "../actor";

type Output = Required<WorkspaceGeneralInput>;

export async function updateGeneralSettings(actor: Actor, input: Output) {
  return getDb().$transaction(async (tx) => {
    const before = await findWorkspace(actor.workspaceId, tx);
    const updated = await updateWorkspaceSettings(actor.workspaceId, input, tx);
    const changes: Record<string, { from: string; to: string }> = {};
    if (before && before.name !== updated.name) {
      changes.name = { from: before.name, to: updated.name };
    }
    if (before && before.timezone !== updated.timezone) {
      changes.timezone = { from: before.timezone, to: updated.timezone };
    }
    if (Object.keys(changes).length > 0) {
      await audit(
        tx,
        actor,
        "workspace.updated",
        { type: "workspace", id: actor.workspaceId },
        changes,
      );
    }
    return updated;
  });
}
