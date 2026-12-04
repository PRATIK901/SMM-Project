import "server-only";

import { redirect } from "next/navigation";
import { NextResponse } from "next/server";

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

/** For Route Handlers: turns an AccessError into a JSON 401/403 response. */
export function accessErrorResponse(error: unknown): NextResponse | null {
  if (!isAccessError(error)) return null;
  return NextResponse.json(
    { error: { code: error.code, message: error.message } },
    { status: error.status },
  );
}
