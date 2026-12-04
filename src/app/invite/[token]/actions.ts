"use server";

import { redirect } from "next/navigation";

import { APP_HOME_PATH } from "@/lib/auth/redirects";
import { requireUser } from "@/server/auth/access";
import { isAccessError } from "@/server/auth/errors";
import { writeWorkspaceCookie } from "@/server/auth/workspace-cookie";
import { acceptInvitation } from "@/server/services/settings/invitations";
import { UserError } from "@/server/user-error";

/**
 * Accepts the invitation for the signed-in user (who must have the invited
 * email), makes that workspace current and opens the app. Uses requireUser:
 * the person is not a member of the workspace yet.
 */
export async function acceptInvitationAction(
  token: string,
): Promise<{ ok: false; error: string } | void> {
  let user;
  try {
    user = await requireUser();
  } catch (error) {
    if (isAccessError(error)) return { ok: false, error: error.message };
    throw error;
  }

  let workspaceId: string;
  try {
    ({ workspaceId } = await acceptInvitation(user, String(token)));
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    throw error;
  }

  await writeWorkspaceCookie(workspaceId);
  redirect(APP_HOME_PATH);
}
