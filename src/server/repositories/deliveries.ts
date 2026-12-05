import "server-only";

import { type Db, resolveDb } from "./db";

export async function findDeliveryToPublish(
  workspaceId: string,
  deliveryId: string,
  db?: Db,
) {
  return resolveDb(db).postDelivery.findFirst({
    where: { workspaceId, id: deliveryId },
    select: {
      id: true,
      profileId: true,
      publishingPostId: true,
      scheduledTime: true,
      deliveryStatus: true,
      publishingPost: { select: { text: true, createdById: true } },
    },
  });
}

/**
 * PENDING → PUBLISHING, in one conditional UPDATE: of two callers racing
 * for the same delivery only one gets true, so a delivery is sent at most
 * once. False if it isn't pending (already taken or done), its post is a
 * draft, or its send time is after `dueBy`.
 */
export async function claimDelivery(
  workspaceId: string,
  deliveryId: string,
  dueBy: Date,
  db?: Db,
): Promise<boolean> {
  const { count } = await resolveDb(db).postDelivery.updateMany({
    // Drafts are never sent, even if they have send times.
    where: {
      workspaceId,
      id: deliveryId,
      deliveryStatus: "PENDING",
      scheduledTime: { lte: dueBy },
      publishingPost: { isDraft: false },
    },
    data: { deliveryStatus: "PUBLISHING", errorMessage: null },
  });
  return count === 1;
}

export async function markDeliveryPublished(
  workspaceId: string,
  deliveryId: string,
  messageId: string,
  db?: Db,
) {
  await resolveDb(db).postDelivery.updateMany({
    where: { workspaceId, id: deliveryId },
    data: { deliveryStatus: "PUBLISHED", publishedMessageId: messageId },
  });
}

export async function markDeliveryFailed(
  workspaceId: string,
  deliveryId: string,
  error: string,
  db?: Db,
) {
  await resolveDb(db).postDelivery.updateMany({
    where: { workspaceId, id: deliveryId },
    data: { deliveryStatus: "FAILED", errorMessage: error.slice(0, 1000) },
  });
}

/**
 * PUBLISHING → PENDING, after the provider said the call certainly had no
 * effect (a retryable ProviderError), so a later job can send it.
 */
export async function releaseDelivery(
  workspaceId: string,
  deliveryId: string,
  error: string,
  db?: Db,
) {
  await resolveDb(db).postDelivery.updateMany({
    where: { workspaceId, id: deliveryId, deliveryStatus: "PUBLISHING" },
    data: { deliveryStatus: "PENDING", errorMessage: error.slice(0, 1000) },
  });
}

/** PENDING → FAILED (a publish job gave up after its last retry). */
export async function failPendingDelivery(
  workspaceId: string,
  deliveryId: string,
  error: string,
  db?: Db,
) {
  await resolveDb(db).postDelivery.updateMany({
    where: { workspaceId, id: deliveryId, deliveryStatus: "PENDING" },
    data: { deliveryStatus: "FAILED", errorMessage: error.slice(0, 1000) },
  });
}

/** FAILED → PENDING (an owner retried the failed publish job). */
export async function reopenFailedDelivery(
  workspaceId: string,
  deliveryId: string,
  db?: Db,
): Promise<boolean> {
  const { count } = await resolveDb(db).postDelivery.updateMany({
    where: { workspaceId, id: deliveryId, deliveryStatus: "FAILED" },
    data: { deliveryStatus: "PENDING", errorMessage: null },
  });
  return count === 1;
}

export const INTERRUPTED_MESSAGE =
  "Sending was interrupted. Check the profile on the network before trying again: the post may already be there.";

/**
 * SYSTEM QUERY (all workspaces), run by the tick: deliveries stuck in
 * PUBLISHING since before `before` were interrupted mid-send (the server
 * stopped). They are marked FAILED, never sent again automatically, because
 * the network may already have the post.
 */
export async function failInterruptedDeliveries(before: Date, db?: Db) {
  const { count } = await resolveDb(db).postDelivery.updateMany({
    where: { deliveryStatus: "PUBLISHING", updatedAt: { lt: before } },
    data: { deliveryStatus: "FAILED", errorMessage: INTERRUPTED_MESSAGE },
  });
  return count;
}

/** Deliveries by id with their profile, for labelling jobs. */
export async function findDeliveriesForLabels(
  workspaceId: string,
  ids: string[],
  db?: Db,
) {
  if (ids.length === 0) return [];
  return resolveDb(db).postDelivery.findMany({
    where: { workspaceId, id: { in: ids } },
    select: {
      id: true,
      scheduledTime: true,
      deliveryStatus: true,
      publishingPostId: true,
      profile: { select: { name: true, networkType: true } },
    },
  });
}
