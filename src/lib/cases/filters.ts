/**
 * The Cases page filters, modelled on the reference doc's Cases endpoint:
 * created_time, updated_time and latest_activity_time ranges, queue_id,
 * type, priority, status, tag_id (eq and neq), assigned_to, created_by and
 * assigned_by; sort by created_time or updated_time (default created_time
 * descending); paging with limit (default 50, max 100) and a "next page"
 * cursor only. Safe for client and server.
 *
 * The doc's API also requires a date filter of at most a week, or case ids;
 * that is a limit of its API, not of this page, so it isn't applied here.
 */
import { z } from "zod";

import { CASE_PRIORITIES, CASE_TYPES } from "@/lib/inbox/schemas";

import { BY_RULE, CASE_STATUSES } from "./labels";

export const CASES_PAGE_SIZE = 50;
export const CASES_MAX_PAGE_SIZE = 100;

export const CASE_SORTS = [
  "created_time:desc",
  "created_time:asc",
  "updated_time:desc",
  "updated_time:asc",
] as const;
export type CaseSort = (typeof CASE_SORTS)[number];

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

const RANGES = [
  ["createdFrom", "createdBefore"],
  ["updatedFrom", "updatedBefore"],
  ["activityFrom", "activityBefore"],
] as const;

export const caseFiltersSchema = z
  .object({
    /** Doc: created_time range (from inclusive, before exclusive). */
    createdFrom: instant.optional(),
    createdBefore: instant.optional(),
    /** Doc: updated_time (metadata changes only). */
    updatedFrom: instant.optional(),
    updatedBefore: instant.optional(),
    /** Doc: latest_activity_time (updates, comments and messages). */
    activityFrom: instant.optional(),
    activityBefore: instant.optional(),
    /** Doc: queue_id. */
    queueIds: list(z.uuid()).optional(),
    /** Doc: type (GENERAL, SUPPORT, LEAD, QUESTION, FEEDBACK). */
    types: list(z.enum(CASE_TYPES)).optional(),
    /** Doc: priority. */
    priorities: list(z.enum(CASE_PRIORITIES)).optional(),
    /** Doc: status (OPEN, ON_HOLD, CLOSED). */
    statuses: list(z.enum(CASE_STATUSES)).optional(),
    /** Doc: tag_id.eq — has any of these tags. */
    tagIds: list(z.uuid()).optional(),
    /** Doc: tag_id.neq — has none of these tags. */
    excludeTagIds: list(z.uuid()).optional(),
    /** Doc: assigned_to. */
    assignedTo: list(z.uuid()).optional(),
    /** Doc: created_by. */
    createdBy: list(z.uuid()).optional(),
    /** Doc: assigned_by — users, or "rule" for the queue's round-robin. */
    assignedBy: list(z.union([z.uuid(), z.literal(BY_RULE)])).optional(),
    sort: z.enum(CASE_SORTS).default("created_time:desc"),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(CASES_MAX_PAGE_SIZE)
      .default(CASES_PAGE_SIZE),
    cursor: z.string().max(500).optional(),
  })
  .superRefine((value, ctx) => {
    for (const [from, before] of RANGES) {
      const a = value[from];
      const b = value[before];
      if (a && b && a >= b) {
        ctx.addIssue({
          code: "custom",
          path: [before],
          message: "The end of the date range must be after its start.",
        });
      }
    }
    // The doc: the updated_time and latest_activity_time ranges "cannot be
    // chronologically before the created_time range".
    for (const [from, label] of [
      ["updatedFrom", "updated"],
      ["activityFrom", "latest activity"],
    ] as const) {
      const start = value[from];
      if (start && value.createdFrom && start < value.createdFrom) {
        ctx.addIssue({
          code: "custom",
          path: [from],
          message: `The ${label} range can't start before the created range.`,
        });
      }
    }
  });

export type CaseFilters = z.output<typeof caseFiltersSchema>;

/** The filters as URL query parameters (lists comma-joined, dates ISO). */
export function caseFiltersToParams(
  filters: Partial<Record<string, string | string[] | Date | number>>,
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
