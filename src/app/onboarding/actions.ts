"use server";

import { redirect } from "next/navigation";

import { APP_HOME_PATH } from "@/lib/auth/redirects";
import {
  type CreateWorkspaceInput,
  createWorkspaceSchema,
  fieldErrorsFrom,
  type FormResult,
} from "@/lib/auth/schemas";
import { requireUser } from "@/server/auth/access";
import { isAccessError } from "@/server/auth/errors";
import { writeWorkspaceCookie } from "@/server/auth/workspace-cookie";
import { createWorkspaceForUser } from "@/server/services/onboarding";

/**
 * Creates a workspace owned by the signed-in user and makes it current.
 * Uses requireUser (not requireWorkspaceMember): the user may have no
 * workspace yet, and creating one needs no role in another workspace.
 */
export async function createWorkspace(
  input: CreateWorkspaceInput,
): Promise<FormResult<CreateWorkspaceInput>> {
  let user;
  try {
    user = await requireUser();
  } catch (error) {
    if (isAccessError(error)) return { ok: false, error: error.message };
    throw error;
  }

  const parsed = createWorkspaceSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const workspace = await createWorkspaceForUser(user, parsed.data);
  await writeWorkspaceCookie(workspace.id);
  redirect(APP_HOME_PATH);
}
