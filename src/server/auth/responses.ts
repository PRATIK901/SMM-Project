import "server-only";

import { redirect } from "next/navigation";
import { NextResponse } from "next/server";

import { can, type Permission } from "@/lib/auth/permissions";
import type { Role } from "@/lib/auth/roles";
import { LOGIN_PATH, ONBOARDING_PATH } from "@/lib/auth/redirects";

import { requireWorkspaceMember, type WorkspaceContext } from "./access";
import { isAccessError } from "./errors";

/**
 * For pages: requireWorkspaceMember, but sends signed-out users to /login and
 * users without a workspace to /onboarding instead of throwing.
 */
export async function requireWorkspacePage(
  minRole: Role = "VIEWER",
): Promise<WorkspaceContext> {
  try {
    return await requireWorkspaceMember(minRole);
  } catch (error) {
    if (isAccessError(error) && error.code === "UNAUTHENTICATED") {
      redirect(LOGIN_PATH);
    }
    if (isAccessError(error) && error.code === "NO_WORKSPACE") {
      redirect(ONBOARDING_PATH);
    }
    throw error;
  }
}

/**
 * For pages that need a permission: the workspace context plus whether the
 * user's role allows `permission`. Pages render a "no access" notice when
 * `allowed` is false and must not load the protected data.
 */
export async function requirePagePermission(
  permission: Permission,
): Promise<WorkspaceContext & { allowed: boolean }> {
  const ctx = await requireWorkspacePage();
  return { ...ctx, allowed: can(ctx.role, permission) };
}

/** For Route Handlers: turns an AccessError into a JSON 401/403 response. */
export function accessErrorResponse(error: unknown): NextResponse | null {
  if (!isAccessError(error)) return null;
  return NextResponse.json(
    { error: { code: error.code, message: error.message } },
    { status: error.status },
  );
}
