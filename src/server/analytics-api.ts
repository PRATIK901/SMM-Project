import "server-only";

import { AnalyticsRequestError } from "@/lib/analytics/request";
import { badRequest, inboxRoute, noStore } from "@/server/inbox-api";

/**
 * Runs an analytics request for the current workspace member (any role
 * may read). The body is JSON in the doc's request style; a bad request
 * (including a page past the last one) is a 400.
 */
export async function analyticsRoute(
  request: Request,
  run: (workspaceId: string, body: unknown) => Promise<unknown>,
): Promise<Response> {
  return inboxRoute(async (actor) => {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return badRequest("The request body must be JSON.");
    }
    try {
      return Response.json(await run(actor.workspaceId, body), {
        headers: noStore,
      });
    } catch (error) {
      if (error instanceof AnalyticsRequestError) {
        return badRequest(error.message, error.field);
      }
      throw error;
    }
  });
}
