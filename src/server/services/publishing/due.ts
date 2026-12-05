import "server-only";

import { findDueDeliveries } from "@/server/repositories/publishing";

import { type PublishOutcome, publishDelivery } from "./publish-delivery";

/** At most this many deliveries per scheduler call. */
export const DUE_BATCH_SIZE = 50;

/**
 * Sends every delivery that is due (PENDING, non-draft, send time at or
 * before `now`), oldest first. Each one is claimed before sending, so
 * overlapping scheduler calls never send the same delivery twice.
 */
export async function publishDueDeliveries(
  now: Date = new Date(),
  batchSize = DUE_BATCH_SIZE,
) {
  const due = await findDueDeliveries(now, batchSize);
  const outcomes: PublishOutcome["status"][] = [];
  for (const delivery of due) {
    const outcome = await publishDelivery(delivery.workspaceId, delivery.id);
    outcomes.push(outcome.status);
  }
  return {
    due: due.length,
    published: outcomes.filter((s) => s === "PUBLISHED").length,
    failed: outcomes.filter((s) => s === "FAILED").length,
    skipped: outcomes.filter((s) => s === "SKIPPED").length,
  };
}
