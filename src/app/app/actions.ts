"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { APP_HOME_PATH } from "@/lib/auth/redirects";
import { NETWORK_LABELS } from "@/providers/networks";
import { workspaceAction } from "@/server/actions";
import { requireUser } from "@/server/auth/access";
import { isAccessError } from "@/server/auth/errors";
import { writeWorkspaceCookie } from "@/server/auth/workspace-cookie";
import { findMembership } from "@/server/repositories/memberships";
import { actorFrom } from "@/server/services/actor";
import { clearDemoData, loadDemoData } from "@/server/services/demo-data";

/**
 * Makes `workspaceId` the current workspace, after checking on the server
 * that the signed-in user is a member of it. (requireWorkspaceMember checks
 * the workspace that is current *before* the switch, so it can't be used.)
 */
export async function switchWorkspace(
  workspaceId: string,
): Promise<{ ok: false; error: string } | void> {
  let user;
  try {
    user = await requireUser();
  } catch (error) {
    if (isAccessError(error)) return { ok: false, error: error.message };
    throw error;
  }

  const membership = await findMembership(workspaceId, user.id);
  if (!membership) {
    return { ok: false, error: "You are not a member of that workspace." };
  }

  await writeWorkspaceCookie(workspaceId);
  redirect(APP_HOME_PATH);
}

const noInput = z.object({}).optional();

/** Home → "Load demo data". Returns a message for the toast. */
export async function loadDemoDataAction() {
  return workspaceAction("settings.manage", noInput, undefined, async (ctx) => {
    const result = await loadDemoData(actorFrom(ctx));
    if (result.status === "already_loaded") {
      return { message: "Demo data is already loaded." };
    }
    const loaded = `Loaded ${result.profiles} demo profile${result.profiles === 1 ? "" : "s"} with 90 days of history.`;
    return {
      message:
        result.skippedNetworks.length === 0
          ? loaded
          : `${loaded} Your plan's profile limit left out: ${result.skippedNetworks
              .map((n) => NETWORK_LABELS[n])
              .join(", ")}.`,
    };
  });
}

/** Home → "Clear demo data". */
export async function clearDemoDataAction() {
  return workspaceAction("settings.manage", noInput, undefined, async (ctx) => {
    await clearDemoData(actorFrom(ctx));
  });
}
