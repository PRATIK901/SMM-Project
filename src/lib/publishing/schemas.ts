/**
 * Composer and calendar input, validated the same way in the browser and in
 * the Server Actions. Limits marked "Doc" come from the reference doc's
 * Publishing Post Endpoints; "App" limits only keep requests a sane size.
 */
import { z } from "zod";

import { NETWORKS } from "@/providers/networks";

/** App: longest post text we store (no network limit is in the doc). */
export const MAX_POST_TEXT = 10_000;
/** App: most media files on one post. */
export const MAX_POST_MEDIA = 50;
/** App: most send times on one post. */
export const MAX_SEND_TIMES = 50;
/** Doc: universal_video_id "Maximum 255 characters". */
export const MAX_UNIVERSAL_VIDEO_ID = 255;
/** Doc: custom_labels "Maximum 25 labels, each with a maximum of 255 characters". */
export const MAX_CUSTOM_LABELS = 25;
export const MAX_CUSTOM_LABEL_LENGTH = 255;

export const POST_INTENTS = ["draft", "schedule", "publish_now"] as const;
export type PostIntent = (typeof POST_INTENTS)[number];

const text = z
  .string()
  .max(MAX_POST_TEXT, `Text can be at most ${MAX_POST_TEXT} characters.`);

export const facebookTrackingSchema = z.object({
  universalVideoId: z
    .string()
    .trim()
    .max(
      MAX_UNIVERSAL_VIDEO_ID,
      `The universal video ID can be at most ${MAX_UNIVERSAL_VIDEO_ID} characters.`,
    ),
  customLabels: z
    .array(
      z
        .string()
        .trim()
        .min(1, "Custom labels can't be empty.")
        .max(
          MAX_CUSTOM_LABEL_LENGTH,
          `Each custom label can be at most ${MAX_CUSTOM_LABEL_LENGTH} characters.`,
        ),
    )
    .max(MAX_CUSTOM_LABELS, `At most ${MAX_CUSTOM_LABELS} custom labels.`),
});

export const postInputSchema = z
  .object({
    /** Set when editing an existing post. */
    postId: z.uuid().optional(),
    groupId: z.uuid({ error: "Choose a group." }),
    profileIds: z
      .array(z.uuid())
      .min(1, "Choose at least one profile.")
      .refine((ids) => new Set(ids).size === ids.length, "Duplicate profile."),
    text,
    networkTexts: z
      .array(z.object({ network: z.enum(NETWORKS), text }))
      .refine(
        (items) => new Set(items.map((i) => i.network)).size === items.length,
        "One text per network.",
      ),
    media: z
      .array(
        z.object({
          mediaId: z.uuid(),
          facebook: facebookTrackingSchema.nullable(),
        }),
      )
      .max(MAX_POST_MEDIA, `At most ${MAX_POST_MEDIA} files per post.`)
      .refine(
        (items) => new Set(items.map((i) => i.mediaId)).size === items.length,
        "Each file can be attached once.",
      ),
    tagIds: z.array(z.uuid()),
    intent: z.enum(POST_INTENTS),
    /** UTC ISO instants; the browser converts from the workspace time zone. */
    scheduledTimes: z
      .array(z.iso.datetime({ offset: true, error: "Enter a valid time." }))
      .max(MAX_SEND_TIMES, `At most ${MAX_SEND_TIMES} send times.`),
    /** The user saw which profiles the media will drop and agreed. */
    acknowledgeDroppedProfiles: z.boolean().default(false),
  })
  .superRefine((value, ctx) => {
    if (value.intent === "schedule" && value.scheduledTimes.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["scheduledTimes"],
        message: "Add at least one send time.",
      });
    }
    const hasText =
      value.text.trim() !== "" ||
      value.networkTexts.some((t) => t.text.trim() !== "");
    if (value.intent !== "draft" && !hasText && value.media.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["text"],
        message: "Add text or media.",
      });
    }
  });

export type PostInput = z.input<typeof postInputSchema>;

export const rescheduleSchema = z.object({
  deliveryId: z.uuid(),
  scheduledTime: z.iso.datetime({ offset: true, error: "Enter a valid time." }),
});

export const deliveryIdSchema = z.object({ deliveryId: z.uuid() });
export const postIdSchema = z.object({ postId: z.uuid() });

/** Calendar status filter (the prompt's draft / scheduled / published / failed). */
export const CALENDAR_STATUSES = [
  "DRAFT",
  "SCHEDULED",
  "PUBLISHED",
  "FAILED",
] as const;
export type CalendarStatus = (typeof CALENDAR_STATUSES)[number];

export const CALENDAR_STATUS_LABELS: Record<CalendarStatus, string> = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  PUBLISHED: "Published",
  FAILED: "Failed",
};

/** A delivery's calendar status: drafts first, then the delivery's state. */
export function calendarStatus(
  isDraft: boolean,
  deliveryStatus: "PENDING" | "PUBLISHING" | "PUBLISHED" | "FAILED",
): CalendarStatus {
  if (isDraft) return "DRAFT";
  if (deliveryStatus === "PUBLISHED") return "PUBLISHED";
  if (deliveryStatus === "FAILED") return "FAILED";
  return "SCHEDULED";
}
