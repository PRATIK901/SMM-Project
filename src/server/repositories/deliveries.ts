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
 * PENDING → PUBLISHING. False if it wasn't pending (already taken) or its
 * post is a draft.
 */
export async function claimDelivery(
  workspaceId: string,
  deliveryId: string,
  db?: Db,
): Promise<boolean> {
  const { count } = await resolveDb(db).postDelivery.updateMany({
    // Drafts are never sent, even if they have send times.
    where: {
      workspaceId,
      id: deliveryId,
      deliveryStatus: "PENDING",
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
