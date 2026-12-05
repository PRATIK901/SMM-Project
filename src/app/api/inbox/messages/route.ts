import type { NextRequest } from "next/server";

import { inboxFiltersSchema } from "@/lib/inbox/filters";
import { badRequest, inboxRoute, noStore } from "@/server/inbox-api";
import { listInbox } from "@/server/services/inbox/view";

/**
 * GET /api/inbox/messages — one page of the current workspace's messages.
 * Query: groupId, profileIds, createdFrom, createdBefore, postTypes, tagIds,
 * languages, fromGuids, actionSince, sort (asc|desc), limit (≤ 100), cursor.
 * Lists are comma-separated. Responds { data, paging?: { nextCursor } }.
 */
export async function GET(request: NextRequest) {
  return inboxRoute(async (actor) => {
    const parsed = inboxFiltersSchema.safeParse(
      Object.fromEntries(request.nextUrl.searchParams),
    );
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return badRequest(
        issue?.message ?? "Invalid filters.",
        String(issue?.path[0] ?? ""),
      );
    }
    return Response.json(await listInbox(actor.workspaceId, parsed.data), {
      headers: noStore,
    });
  });
}
