import { timingSafeEqual } from "node:crypto";

import { getServerEnv } from "@/server/env";
import { publishDueDeliveries } from "@/server/services/publishing/due";

/**
 * Called by a scheduler (Vercel Cron, Supabase pg_cron + pg_net, GitHub
 * Actions, …) about once a minute with "Authorization: Bearer <CRON_SECRET>".
 * Sends the deliveries that are due. Without CRON_SECRET set, it refuses.
 */
function authorized(request: Request): boolean {
  const secret = getServerEnv().CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handle(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await publishDueDeliveries();
  return Response.json(result);
}

export const GET = handle;
export const POST = handle;
