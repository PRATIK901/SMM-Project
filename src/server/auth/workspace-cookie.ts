import "server-only";

import { cookies } from "next/headers";

/**
 * Remembers which workspace the user is looking at. It is only a preference:
 * requireWorkspaceMember re-checks membership on every request.
 */
export const WORKSPACE_COOKIE = "current_workspace";

export async function readWorkspaceCookie(): Promise<string | null> {
  return (await cookies()).get(WORKSPACE_COOKIE)?.value ?? null;
}

/** Only callable from Server Actions and Route Handlers. */
export async function writeWorkspaceCookie(workspaceId: string) {
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export async function clearWorkspaceCookie() {
  (await cookies()).delete(WORKSPACE_COOKIE);
}
