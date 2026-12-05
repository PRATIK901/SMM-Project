import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { getServerEnv } from "@/server/env";

/** The header Supabase Cron sends (see the jobs_tick_cron migration). */
export const JOBS_SECRET_HEADER = "x-jobs-secret";

function digest(value: string) {
  return createHash("sha256").update(value, "utf8").digest();
}

/**
 * True when the request carries JOBS_SECRET in the x-jobs-secret header.
 * Both sides are hashed to the same length first, so the comparison takes
 * the same time whatever the input (no length or prefix leaks). Always
 * false while JOBS_SECRET isn't set. Every route under /api/jobs calls it
 * first (the proxy doesn't run on /api).
 */
export function hasJobsSecret(request: Request): boolean {
  const secret = getServerEnv().JOBS_SECRET;
  if (!secret) return false;
  const given = request.headers.get(JOBS_SECRET_HEADER);
  if (!given) return false;
  return timingSafeEqual(digest(given), digest(secret));
}

export function jobsUnauthorized() {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}
