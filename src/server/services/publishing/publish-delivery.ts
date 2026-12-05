import "server-only";

import type { MediaToPublish } from "@/providers/types";
import { ProviderError, UnsupportedCapabilityError } from "@/providers/errors";
import { getDb } from "@/server/db";
import {
  claimDelivery,
  findDeliveryToPublish,
  markDeliveryFailed,
  markDeliveryPublished,
  releaseDelivery,
} from "@/server/repositories/deliveries";
import { createMessage } from "@/server/repositories/messages";
import { findPostContentForDelivery } from "@/server/repositories/publishing";
import { findProfileForProvider } from "@/server/repositories/social-profiles";

import { providerFor } from "../profiles/provider-context";

export type PublishOutcome =
  | { status: "PUBLISHED"; messageId: string }
  | { status: "FAILED"; error: string }
  /** The provider said nothing was posted and to try later: PENDING again. */
  | { status: "RETRY"; error: string; retryAfterMs: number | null }
  | { status: "SKIPPED"; reason: string };

/** Reads a media library file's bytes, for adapters that upload them. */
export type MediaReader = (storagePath: string) => Promise<Uint8Array>;

/** Used when no reader was given: says why the file can't be read. */
export const noMediaReader: MediaReader = async () => {
  throw new Error(
    "Media files can't be read here: set SUPABASE_SECRET_KEY so background jobs can read the media library.",
  );
};

/**
 * Publishes one PostDelivery through its profile's provider. A PENDING
 * delivery of a non-draft post is claimed (PUBLISHING) first, so it's never
 * sent twice. The text is the post's override for the profile's network, or
 * the post's own text; media go in the post's order. On success the delivery
 * is PUBLISHED and the network's message is stored as a Message linked to
 * the post. A retryable ProviderError puts it back to PENDING (RETRY);
 * any other failure makes it FAILED with the reason.
 */
export async function publishDelivery(
  workspaceId: string,
  deliveryId: string,
  readMedia: MediaReader = noMediaReader,
  now: Date = new Date(),
): Promise<PublishOutcome> {
  const db = getDb();
  const delivery = await findDeliveryToPublish(workspaceId, deliveryId, db);
  if (!delivery) return { status: "SKIPPED", reason: "Delivery not found." };
  if (!(await claimDelivery(workspaceId, deliveryId, now, db))) {
    return {
      status: "SKIPPED",
      reason:
        "Delivery is not pending (already sent or being sent), not due yet, or its post is a draft.",
    };
  }

  const fail = async (error: string): Promise<PublishOutcome> => {
    await markDeliveryFailed(workspaceId, deliveryId, error, db);
    return { status: "FAILED", error };
  };

  const [profile, post] = await Promise.all([
    findProfileForProvider(workspaceId, delivery.profileId, db),
    findPostContentForDelivery(workspaceId, delivery.publishingPostId, db),
  ]);
  if (!profile || profile.connectionStatus !== "CONNECTED") {
    return fail("The profile is not connected.");
  }
  if (!post) return fail("The post no longer exists.");

  try {
    const { provider, context } = providerFor(profile);
    const capabilities = provider.capabilities(profile.networkType);
    if (!capabilities.publish) {
      throw new UnsupportedCapabilityError(profile.networkType, "publish");
    }
    if (post.media.length > 0 && !capabilities.uploadMedia) {
      throw new UnsupportedCapabilityError(profile.networkType, "uploadMedia");
    }

    const isFacebook = profile.networkType === "FACEBOOK";
    const media: MediaToPublish[] = [];
    for (const item of post.media) {
      const asset = item.mediaAsset;
      const uploaded = await provider.uploadMedia(context, {
        filename: asset.originalFilename ?? asset.id,
        contentType: asset.contentType,
        sizeBytes: Number(asset.sizeBytes),
        mediaType: asset.mediaType,
        readBytes: () => readMedia(asset.storagePath),
      });
      // Doc: tracking "Only applies to VIDEO media on posts that include a
      // Facebook profile, and is ignored for all other media types and
      // networks".
      const tracked =
        isFacebook &&
        asset.mediaType === "VIDEO" &&
        (item.facebookUniversalVideoId || item.facebookCustomLabels.length > 0);
      media.push({
        ...uploaded,
        mediaType: asset.mediaType,
        facebookTracking: tracked
          ? {
              universalVideoId: item.facebookUniversalVideoId,
              customLabels: item.facebookCustomLabels,
            }
          : null,
      });
    }

    const override = post.networkTexts.find(
      (t) => t.network === profile.networkType,
    );
    const published = await provider.publish(context, {
      text: override?.text ?? post.text,
      media,
      scheduledTime: delivery.scheduledTime,
    });
    return await db.$transaction(async (tx) => {
      const message = await createMessage(
        workspaceId,
        profile,
        published,
        {
          publishingPostId: delivery.publishingPostId,
          sentById: post.createdById,
        },
        tx,
      );
      await markDeliveryPublished(workspaceId, deliveryId, message.id, tx);
      return { status: "PUBLISHED" as const, messageId: message.id };
    });
  } catch (error) {
    if (error instanceof ProviderError && error.retryable) {
      await releaseDelivery(workspaceId, deliveryId, error.message, db);
      return {
        status: "RETRY",
        error: error.message,
        retryAfterMs: error.retryAfterMs,
      };
    }
    return fail(error instanceof Error ? error.message : "Publishing failed.");
  }
}
