import type { NextRequest } from "next/server";

import { caseFiltersSchema } from "@/lib/cases/filters";
import { badRequest, inboxRoute, noStore } from "@/server/inbox-api";
import { listCasesPage } from "@/server/services/cases/view";

/**
 * GET /api/cases — one page of the current workspace's cases, filtered
 * like the doc's Cases endpoint. Query: createdFrom, createdBefore,
 * updatedFrom, updatedBefore, activityFrom, activityBefore, queueIds,
 * types, priorities, statuses, tagIds, excludeTagIds, assignedTo,
 * createdBy, assignedBy (user ids or "rule"), sort
 * (created_time|updated_time:asc|desc), limit (≤ 100), cursor. Lists are
 * comma-separated. Responds { data, paging?: { nextCursor } }.
 */
export async function GET(request: NextRequest) {
  return inboxRoute(async (actor) => {
    const parsed = caseFiltersSchema.safeParse(
      Object.fromEntries(request.nextUrl.searchParams),
    );
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return badRequest(
        issue?.message ?? "Invalid filters.",
        String(issue?.path[0] ?? ""),
      );
    }
    return Response.json(await listCasesPage(actor.workspaceId, parsed.data), {
      headers: noStore,
    });
  });
}
