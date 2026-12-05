import "server-only";

import { UnsupportedCapabilityError } from "@/providers/errors";
import { getDb } from "@/server/db";
import { createMessage } from "@/server/repositories/messages";
import {
  claimDelivery,
  findDeliveryToPublish,
  markDeliveryFailed,
  markDeliveryPublished,
} from "@/server/repositories/deliveries";
import { findProfileForProvider } from "@/server/repositories/social-profiles";

import { providerFor } from "../profiles/provider-context";

export type PublishOutcome =
  | { status: "PUBLISHED"; messageId: string }
  | { status: "FAILED"; error: string }
  | { status: "SKIPPED"; reason: string };

/**
 * Publishes one PostDelivery through its profile's provider. A PENDING
 * delivery is claimed (PUBLISHING) first so it's never sent twice. On
 * success the delivery is PUBLISHED and the network's message is stored as
 * a Message linked to the post; on failure it's FAILED with the reason.
 * (The Demo provider "publishes" by returning a matching message.)
 */
export async function publishDelivery(
  workspaceId: string,
  deliveryId: string,
): Promise<PublishOutcome> {
  const db = getDb();
  const delivery = await findDeliveryToPublish(workspaceId, deliveryId, db);
  if (!delivery) return { status: "SKIPPED", reason: "Delivery not found." };
  if (!(await claimDelivery(workspaceId, deliveryId, db))) {
    return { status: "SKIPPED", reason: "Delivery is not pending." };
  }

  const fail = async (error: string): Promise<PublishOutcome> => {
    await markDeliveryFailed(workspaceId, deliveryId, error, db);
    return { status: "FAILED", error };
  };

  const profile = await findProfileForProvider(
    workspaceId,
    delivery.profileId,
    db,
  );
  if (!profile || profile.connectionStatus !== "CONNECTED") {
    return fail("The profile is not connected.");
  }

  try {
    const { provider, context } = providerFor(profile);
    if (!provider.capabilities(profile.networkType).publish) {
      throw new UnsupportedCapabilityError(profile.networkType, "publish");
    }
    const published = await provider.publish(context, {
      text: delivery.publishingPost.text,
      media: [],
      scheduledTime: delivery.scheduledTime,
    });
    return await db.$transaction(async (tx) => {
      const message = await createMessage(
        workspaceId,
        profile,
        published,
        {
          publishingPostId: delivery.publishingPostId,
          sentById: delivery.publishingPost.createdById,
        },
        tx,
      );
      await markDeliveryPublished(workspaceId, deliveryId, message.id, tx);
      return { status: "PUBLISHED" as const, messageId: message.id };
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Publishing failed.");
  }
}
