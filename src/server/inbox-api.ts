import "server-only";

import { NextResponse } from "next/server";

import { requireWorkspaceMember } from "@/server/auth/access";
import { accessErrorResponse } from "@/server/auth/responses";
import { actorFrom, type Actor } from "@/server/services/actor";
import { UserError } from "@/server/user-error";

/** JSON 400 in the shape the inbox client reads. */
export function badRequest(message: string, field?: string) {
  return NextResponse.json(
    { error: { code: "BAD_REQUEST", message, field } },
    { status: 400 },
  );
}

/**
 * Runs an inbox read for the current workspace member (any role may read).
 * Access errors become 401/403, UserErrors 400.
 */
export async function inboxRoute(
  fn: (actor: Actor) => Promise<Response>,
): Promise<Response> {
  try {
    const ctx = await requireWorkspaceMember();
    return await fn(actorFrom(ctx));
  } catch (error) {
    const access = accessErrorResponse(error);
    if (access) return access;
    if (error instanceof UserError)
      return badRequest(error.message, error.field);
    throw error;
  }
}

export const noStore = { "Cache-Control": "private, no-store" };
