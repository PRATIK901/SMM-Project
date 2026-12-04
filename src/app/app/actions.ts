"use server";

import { redirect } from "next/navigation";

import { APP_HOME_PATH } from "@/lib/auth/redirects";
import { requireUser } from "@/server/auth/access";
import { isAccessError } from "@/server/auth/errors";
import { writeWorkspaceCookie } from "@/server/auth/workspace-cookie";
import { findMembership } from "@/server/repositories/memberships";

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
