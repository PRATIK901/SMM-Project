import "server-only";

import { ListeningRequestError } from "@/lib/listening/request";
import { badRequest, inboxRoute, noStore } from "@/server/inbox-api";
import { TopicNotFoundError } from "@/server/services/listening/query";

/**
 * Runs a Listening request for the current workspace member (any role may
 * read). The body is JSON in the doc's request shape; a bad request
 * (including a page past the last one) is a 400, an unknown topic a 404.
 */
export async function listeningRoute(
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
      if (error instanceof ListeningRequestError) {
        return badRequest(error.message, error.field);
      }
      if (error instanceof TopicNotFoundError) {
        return Response.json(
          { error: { code: "NOT_FOUND", message: error.message } },
          { status: 404, headers: noStore },
        );
      }
      throw error;
    }
  });
}
