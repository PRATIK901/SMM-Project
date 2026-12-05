import "server-only";

import { formatInTimeZone } from "date-fns-tz";

import { Prisma } from "@/generated/prisma/client";
import type { Network } from "@/generated/prisma/enums";
import {
  countByMonth,
  fanOut,
  monthBounds,
  normalizeScheduledTimes,
  roundDownToMinute,
} from "@/lib/publishing/schedule";
import type { postInputSchema } from "@/lib/publishing/schemas";
import { NETWORK_LABELS } from "@/providers/networks";
import { capabilitiesFor, mediaProblemForProfile } from "@/providers/registry";
import { getDb } from "@/server/db";
import type { Db } from "@/server/repositories/db";
import { findGroup } from "@/server/repositories/groups";
import {
  countDeliveriesInRange,
  countPostDeliveries,
  countSentDeliveries,
  createPostRows,
  deleteDeliveryRow,
  deletePostRow,
  findDelivery,
  findMediaAssets,
  findPostForEdit,
  findProfilesInGroup,
  listTagsForGroup,
  lockScheduledPostLimit,
  type PostRows,
  replacePostRows,
  rescheduleDeliveryRow,
} from "@/server/repositories/publishing";
import { UserError } from "@/server/user-error";

import { type Actor, audit } from "../actor";
import {
  type MediaReader,
  type PublishOutcome,
  publishDelivery,
} from "./publish-delivery";

type PostInput = import("zod").output<typeof postInputSchema>;

export interface DroppedProfile {
  id: string;
  name: string;
  network: Network;
  reason: string;
}

export type SavePostResult =
  | { status: "needs_confirmation"; dropped: DroppedProfile[] }
  | {
      status: "saved";
      postId: string;
      deliveries: number;
      dropped: DroppedProfile[];
      published: PublishOutcome[];
    };

export interface PublishingContext {
  /** Workspace time zone: the monthly limit counts calendar months in it. */
  timeZone: string;
  now: Date;
  readMedia?: MediaReader;
}

const SENT_POST =
  "This post has already been sent to at least one profile, so it can't be edited. You can still reschedule or delete its other deliveries on the calendar.";

/**
 * The plan's monthly limit (Plan.maxScheduledPostsPerMonth): every delivery
 * of a non-draft post counts in the calendar month of its send time, in the
 * workspace time zone. Call inside the transaction that writes the
 * deliveries (the workspace row is locked).
 */
async function checkMonthlyLimit(
  actor: Actor,
  times: Date[],
  timeZone: string,
  exclude: { excludePostId?: string; excludeDeliveryId?: string },
  tx: Db,
) {
  const limit = await lockScheduledPostLimit(actor.workspaceId, tx);
  if (limit === null) return;
  for (const [key, adding] of countByMonth(times, timeZone)) {
    const bounds = monthBounds(key, timeZone);
    const existing = await countDeliveriesInRange(
      actor.workspaceId,
      bounds,
      exclude,
      tx,
    );
    if (existing + adding > limit) {
      const month = formatInTimeZone(bounds.start, timeZone, "MMMM yyyy");
      throw new UserError(
        `Your plan allows ${limit} scheduled post${limit === 1 ? "" : "s"} a month (one per profile per send time). ${month} already has ${existing}, and this would add ${adding}.`,
      );
    }
  }
}

function isUniqueViolation(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

/**
 * Creates or replaces a post from the composer, following the doc's
 * Publishing Post rules:
 * - every profile must be in the post's group ("Multiple profiles on a post
 *   must exist within the same group");
 * - profiles that can't take the attached media are dropped, but only after
 *   the user has seen the list (`acknowledgeDroppedProfiles`);
 * - send times are rounded down to the minute and must be in the future;
 * - fan-out: one PostDelivery per profile per send time.
 * Draft → isDraft; Schedule → deliveries; Publish now → one delivery per
 * profile at the current minute, sent straight away.
 */
export async function savePost(
  actor: Actor,
  input: PostInput,
  context: PublishingContext,
): Promise<SavePostResult> {
  const { workspaceId } = actor;
  const isDraft = input.intent === "draft";

  if (input.postId) {
    const existing = await findPostForEdit(workspaceId, input.postId);
    if (!existing) throw new UserError("That post no longer exists.");
    if ((await countSentDeliveries(workspaceId, input.postId)) > 0) {
      throw new UserError(SENT_POST);
    }
  }

  const group = await findGroup(workspaceId, input.groupId);
  if (!group) throw new UserError("That group no longer exists.", "groupId");

  const profiles = await findProfilesInGroup(
    workspaceId,
    input.groupId,
    input.profileIds,
  );
  if (profiles.length !== input.profileIds.length) {
    throw new UserError(
      `All profiles on a post must be in the same group. Choose profiles from "${group.name}" only.`,
      "profileIds",
    );
  }
  for (const p of profiles) {
    const label = `${p.name} (${NETWORK_LABELS[p.networkType]})`;
    if (!capabilitiesFor(p.providerKey, p.networkType).publish) {
      throw new UserError(`${label} can't publish posts.`, "profileIds");
    }
    if (p.connectionStatus === "DISCONNECTED") {
      throw new UserError(`${label} is disconnected.`, "profileIds");
    }
    if (!isDraft && p.connectionStatus !== "CONNECTED") {
      throw new UserError(
        `${label} needs reconnecting before it can post. Save as a draft for now.`,
        "profileIds",
      );
    }
  }

  // Media, in the composer's order.
  const assets = await findMediaAssets(
    workspaceId,
    input.media.map((m) => m.mediaId),
  );
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const media = input.media.map((m) => {
    const asset = assetById.get(m.mediaId);
    if (!asset) {
      throw new UserError(
        "A file on this post is no longer in the media library.",
        "media",
      );
    }
    return { ...m, asset };
  });
  const forValidation = media.map(({ asset }) => ({
    mediaType: asset.mediaType,
    contentType: asset.contentType,
    sizeBytes: Number(asset.sizeBytes),
    filename: asset.originalFilename ?? asset.id,
  }));

  const dropped: DroppedProfile[] = [];
  for (const p of profiles) {
    const reason = mediaProblemForProfile(
      p.providerKey,
      p.networkType,
      forValidation,
    );
    if (reason) {
      dropped.push({ id: p.id, name: p.name, network: p.networkType, reason });
    }
  }
  if (dropped.length === profiles.length) {
    throw new UserError(
      "None of the selected profiles can take this media. Change the media or the profiles.",
      "media",
    );
  }
  if (dropped.length > 0 && !input.acknowledgeDroppedProfiles) {
    return { status: "needs_confirmation", dropped };
  }
  const droppedIds = new Set(dropped.map((d) => d.id));
  const kept = profiles.filter((p) => !droppedIds.has(p.id));
  const keptNetworks = new Set(kept.map((p) => p.networkType));

  const allowedTags = new Set(
    (await listTagsForGroup(workspaceId, input.groupId)).map((t) => t.id),
  );
  if (input.tagIds.some((id) => !allowedTags.has(id))) {
    throw new UserError(
      "A tag isn't available in this group, or was archived.",
      "tagIds",
    );
  }

  let times: Date[];
  if (input.intent === "publish_now") {
    times = [roundDownToMinute(context.now)];
  } else {
    const normalized = normalizeScheduledTimes(
      input.scheduledTimes.map((t) => new Date(t)),
      context.now,
    );
    if (!normalized.ok) throw new UserError(normalized.error, "scheduledTimes");
    times = normalized.times;
  }

  const rows: PostRows = {
    groupId: input.groupId,
    text: input.text.trim() === "" ? null : input.text,
    isDraft,
    userId: actor.userId,
    profileIds: kept.map((p) => p.id),
    media: media.map(({ facebook, asset }) => {
      // Doc: tracking only applies to VIDEO media on posts with a Facebook
      // profile; it's ignored (so not stored) otherwise.
      const tracked =
        facebook !== null &&
        asset.mediaType === "VIDEO" &&
        keptNetworks.has("FACEBOOK");
      return {
        mediaAssetId: asset.id,
        facebookUniversalVideoId:
          tracked && facebook.universalVideoId !== ""
            ? facebook.universalVideoId
            : null,
        facebookCustomLabels: tracked ? facebook.customLabels : [],
      };
    }),
    tagIds: input.tagIds,
    networkTexts: input.networkTexts.filter(
      (t) => keptNetworks.has(t.network) && t.text.trim() !== "",
    ),
    deliveries: fanOut(kept, times).map(({ profile, scheduledTime }) => ({
      profileId: profile.id,
      scheduledTime,
    })),
  };

  let saved: { postId: string; deliveryIds: string[] };
  try {
    saved = await getDb().$transaction(
      async (tx) => {
        if (!isDraft) {
          await checkMonthlyLimit(
            actor,
            rows.deliveries.map((d) => d.scheduledTime),
            context.timeZone,
            { excludePostId: input.postId },
            tx,
          );
        }
        let result: { postId: string; deliveryIds: string[] };
        if (input.postId) {
          // Re-checked inside the transaction: nothing was sent meanwhile.
          if ((await countSentDeliveries(workspaceId, input.postId, tx)) > 0) {
            throw new UserError(SENT_POST);
          }
          const replaced = await replacePostRows(
            workspaceId,
            input.postId,
            rows,
            tx,
          );
          if (!replaced) throw new UserError("That post no longer exists.");
          result = { postId: input.postId, deliveryIds: replaced.deliveryIds };
        } else {
          result = await createPostRows(workspaceId, rows, tx);
        }
        await audit(
          tx,
          actor,
          input.postId ? "post.updated" : "post.created",
          { type: "publishing_post", id: result.postId },
          {
            action: input.intent,
            profiles: rows.profileIds.length,
            deliveries: rows.deliveries.length,
            ...(dropped.length > 0
              ? { droppedProfiles: dropped.map((d) => d.name) }
              : {}),
          },
        );
        return result;
      },
      { timeout: 20_000 },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new UserError("Each send time can be used once per profile.");
    }
    throw error;
  }

  const published: PublishOutcome[] = [];
  if (input.intent === "publish_now") {
    for (const id of saved.deliveryIds) {
      published.push(
        await publishDelivery(workspaceId, id, context.readMedia, context.now),
      );
    }
  }
  return {
    status: "saved",
    postId: saved.postId,
    deliveries: rows.deliveries.length,
    dropped,
    published,
  };
}

const SENT_DELIVERY = "Sent posts can't be changed.";

/** Moves one PENDING or FAILED delivery (a failed one is retried). */
export async function rescheduleDelivery(
  actor: Actor,
  input: { deliveryId: string; scheduledTime: string },
  context: PublishingContext,
) {
  const delivery = await findDelivery(actor.workspaceId, input.deliveryId);
  if (!delivery) throw new UserError("That post no longer exists.");
  if (
    delivery.deliveryStatus === "PUBLISHED" ||
    delivery.deliveryStatus === "PUBLISHING"
  ) {
    throw new UserError(SENT_DELIVERY);
  }
  const normalized = normalizeScheduledTimes(
    [new Date(input.scheduledTime)],
    context.now,
  );
  if (!normalized.ok) throw new UserError(normalized.error, "scheduledTime");
  const time = normalized.times[0]!;

  try {
    await getDb().$transaction(async (tx) => {
      if (!delivery.publishingPost.isDraft) {
        await checkMonthlyLimit(
          actor,
          [time],
          context.timeZone,
          { excludeDeliveryId: delivery.id },
          tx,
        );
      }
      const count = await rescheduleDeliveryRow(
        actor.workspaceId,
        delivery.id,
        time,
        tx,
      );
      if (count === 0) throw new UserError(SENT_DELIVERY);
      await audit(
        tx,
        actor,
        "delivery.rescheduled",
        { type: "post_delivery", id: delivery.id },
        {
          from: delivery.scheduledTime.toISOString(),
          to: time.toISOString(),
        },
      );
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new UserError(
        "This post is already scheduled for that profile at that time.",
      );
    }
    throw error;
  }
  return { scheduledTime: time };
}

/**
 * Deletes one unsent delivery. A non-draft post left with no deliveries is
 * deleted too; a draft stays, without a send time.
 */
export async function deleteDelivery(
  actor: Actor,
  input: { deliveryId: string },
) {
  const delivery = await findDelivery(actor.workspaceId, input.deliveryId);
  if (!delivery) throw new UserError("That post no longer exists.");
  await getDb().$transaction(async (tx) => {
    const count = await deleteDeliveryRow(actor.workspaceId, delivery.id, tx);
    if (count === 0) throw new UserError(SENT_DELIVERY);
    let postDeleted = false;
    if (
      !delivery.publishingPost.isDraft &&
      (await countPostDeliveries(
        actor.workspaceId,
        delivery.publishingPostId,
        tx,
      )) === 0
    ) {
      postDeleted =
        (await deletePostRow(
          actor.workspaceId,
          delivery.publishingPostId,
          tx,
        )) > 0;
    }
    await audit(
      tx,
      actor,
      "delivery.deleted",
      { type: "post_delivery", id: delivery.id },
      {
        scheduledTime: delivery.scheduledTime.toISOString(),
        ...(postDeleted ? { postDeleted: true } : {}),
      },
    );
  });
}

/** Deletes a whole post, if none of it has been sent. */
export async function deletePost(actor: Actor, input: { postId: string }) {
  await getDb().$transaction(async (tx) => {
    if ((await countSentDeliveries(actor.workspaceId, input.postId, tx)) > 0) {
      throw new UserError(
        "Part of this post has been sent, so it can't be deleted. Delete its remaining scheduled deliveries instead.",
      );
    }
    const count = await deletePostRow(actor.workspaceId, input.postId, tx);
    if (count === 0) throw new UserError("That post no longer exists.");
    await audit(tx, actor, "post.deleted", {
      type: "publishing_post",
      id: input.postId,
    });
  });
}
