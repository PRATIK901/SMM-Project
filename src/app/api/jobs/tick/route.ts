import { after } from "next/server";

import { hasJobsSecret, jobsUnauthorized } from "@/server/jobs-auth";
import { runDueJobs } from "@/server/services/jobs/runner";
import { scheduleJobs } from "@/server/services/jobs/schedule";

/**
 * Called every minute by Supabase Cron (pg_cron + pg_net; see the
 * 20261208090100_jobs_tick_cron migration) with the x-jobs-secret header.
 * Queues the work that's due and replies at once; the jobs then run after
 * the response, within this route's maxDuration. Work not finished in time
 * stays in the jobs table and is picked up by the next tick.
 */
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!hasJobsSecret(request)) return jobsUnauthorized();
  const queued = await scheduleJobs(new Date());
  after(async () => {
    try {
      const ran = await runDueJobs();
      if (ran.claimed > 0) console.info("jobs tick", ran);
    } catch (error) {
      console.error("jobs tick failed", error);
    }
  });
  return Response.json({ queued }, { status: 202 });
}
