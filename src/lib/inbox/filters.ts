/**
 * The inbox's message filters, modelled on the reference doc's Messages
 * endpoint filters (group_id, customer_profile_id, created_time, post_type,
 * tag_id, language_code, from.guid, action_last_update_time), its sort
 * (created_time asc/desc, default desc) and its paging (limit default 50,
 * max 100; next page only, through an opaque cursor).
 * Safe for client and server.
 */
import { z } from "zod";

import { POST_TYPES } from "@/providers/networks";
import type { PostType } from "@/generated/prisma/enums";

export const INBOX_PAGE_SIZE = 50;
export const INBOX_MAX_PAGE_SIZE = 100;

const POST_TYPE_VALUES = Object.keys(POST_TYPES) as [PostType, ...PostType[]];

/** Comma-separated query values ("a,b") or an array, as a list. */
const list = <T extends z.ZodType>(item: T) =>
  z.preprocess(
    (value) =>
      typeof value === "string"
        ? value
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean)
        : value,
    z.array(item).max(200),
  );

const instant = z.iso
  .datetime({ offset: true, error: "Invalid date." })
  .transform((value) => new Date(value));

export const inboxFiltersSchema = z
  .object({
    /** Doc: group_id — no more than one group. */
    groupId: z.uuid().optional(),
    /** Doc: customer_profile_id — must all belong to the group. */
    profileIds: list(z.uuid()).optional(),
    /** Doc: created_time range (from inclusive, before exclusive). */
    createdFrom: instant.optional(),
    createdBefore: instant.optional(),
    /** Doc: post_type, from its Post Types table. */
    postTypes: list(z.enum(POST_TYPE_VALUES)).optional(),
    /** Doc: tag_id. */
    tagIds: list(z.uuid()).optional(),
    /** Doc: language_code (ISO 639-1; "un" if unknown). */
    languages: list(z.string().regex(/^[a-z]{2}$/)).optional(),
    /** Doc: from.guid — the author. */
    fromGuids: list(z.string().min(1).max(200)).optional(),
    /** Doc: action_last_update_time — has a Reply, Tag, Like or Complete since. */
    actionSince: instant.optional(),
    sort: z.enum(["desc", "asc"]).default("desc"),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(INBOX_MAX_PAGE_SIZE)
      .default(INBOX_PAGE_SIZE),
    cursor: z.string().max(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (
      value.createdFrom &&
      value.createdBefore &&
      value.createdFrom >= value.createdBefore
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["createdBefore"],
        message: "The end of the date range must be after its start.",
      });
    }
    // The doc: the action range "cannot be chronologically before the
    // created_time range".
    if (
      value.actionSince &&
      value.createdFrom &&
      value.actionSince < value.createdFrom
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["actionSince"],
        message: "“Has action since” can't be before the created date range.",
      });
    }
  });

export type InboxFilters = z.output<typeof inboxFiltersSchema>;
export type InboxFiltersInput = z.input<typeof inboxFiltersSchema>;

/** The filters as URL query parameters (lists comma-joined, dates ISO). */
export function inboxFiltersToParams(
  filters: Partial<{
    groupId: string;
    profileIds: string[];
    createdFrom: Date;
    createdBefore: Date;
    postTypes: string[];
    tagIds: string[];
    languages: string[];
    fromGuids: string[];
    actionSince: Date;
    sort: "asc" | "desc";
    limit: number;
    cursor: string;
  }>,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      if (value.length > 0) params.set(key, value.join(","));
    } else if (value instanceof Date) {
      params.set(key, value.toISOString());
    } else if (value !== "") {
      params.set(key, String(value));
    }
  }
  return params;
}
