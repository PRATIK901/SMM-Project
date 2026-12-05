import type { NextRequest } from "next/server";
import { z } from "zod";

import { inboxRoute, noStore } from "@/server/inbox-api";
import { getInboxMessage } from "@/server/services/inbox/view";

/** GET /api/inbox/messages/:id — the detail pane for one message. */
export async function GET(
  _request: NextRequest,
  ctx: RouteContext<"/api/inbox/messages/[id]">,
) {
  const { id } = await ctx.params;
  return inboxRoute(async (actor) => {
    const detail = z.uuid().safeParse(id).success
      ? await getInboxMessage(actor, id)
      : null;
    if (!detail) {
      return Response.json(
        { error: { code: "NOT_FOUND", message: "Message not found." } },
        { status: 404, headers: noStore },
      );
    }
    return Response.json(detail, { headers: noStore });
  });
}
