import { inboxRoute, noStore } from "@/server/inbox-api";
import { listInboxCaseOptions } from "@/server/services/inbox/view";

/** GET /api/inbox/cases — open cases a message can be added to. */
export async function GET() {
  return inboxRoute(async (actor) =>
    Response.json(await listInboxCaseOptions(actor.workspaceId), {
      headers: noStore,
    }),
  );
}
