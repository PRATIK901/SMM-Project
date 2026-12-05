import "server-only";

import { JOB_PAYLOAD_SCHEMAS } from "@/lib/jobs/jobs";
import { getDb } from "@/server/db";
import { reopenFailedDelivery } from "@/server/repositories/deliveries";
import { findJob, requeueFailedJob } from "@/server/repositories/jobs";
import { UserError } from "@/server/user-error";

import { type Actor, audit } from "../actor";

/**
 * Settings > System "Retry": a FAILED job runs again on the next tick with
 * a fresh set of attempts. For a publish job, a FAILED delivery is made
 * pending again first, so it is sent (it counts against the monthly limit
 * already: failed deliveries do).
 */
export async function retryJob(
  actor: Actor,
  input: { jobId: string },
  now: Date = new Date(),
) {
  await getDb().$transaction(async (tx) => {
    const job = await findJob(actor.workspaceId, input.jobId, tx);
    if (!job) throw new UserError("That job no longer exists.");
    if (job.status !== "FAILED") {
      throw new UserError("Only failed jobs can be retried.");
    }
    if (job.type === "PUBLISH_DELIVERY") {
      const payload = JOB_PAYLOAD_SCHEMAS.PUBLISH_DELIVERY.safeParse(
        job.payload,
      );
      if (payload.success) {
        await reopenFailedDelivery(
          actor.workspaceId,
          payload.data.deliveryId,
          tx,
        );
      }
    }
    if (!(await requeueFailedJob(actor.workspaceId, job.id, now, tx))) {
      throw new UserError("Only failed jobs can be retried.");
    }
    await audit(
      tx,
      actor,
      "job.retried",
      { type: "job", id: job.id },
      { jobType: job.type, attempts: job.attempts, lastError: job.lastError },
    );
  });
}
