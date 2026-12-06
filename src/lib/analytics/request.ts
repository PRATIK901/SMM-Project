/**
 * Analytics requests in the doc's style ("Requests - Analytics Endpoints"):
 * { filters: ["customer_profile_id.eq(…)", "reporting_period.in(a...b)"],
 *   metrics, page, limit } for profiles and, for posts, created_time,
 * internal.tags.id.eq(…), guid.eq/neq(…), plus fields, sort and timezone.
 * Safe for client and server.
 *
 * Limits from the doc: at most 100 profiles per request, a reporting period
 * of at most 1 year, page sizes of 1000 (profiles) and 50 (posts) by
 * default, and at most 10,000 results in all. Ranges use the doc's `in`
 * operator: ".." includes the end value, "..." does not; a date without a
 * time is midnight of that date.
 *
 * Profile ids are this app's profile ids (UUIDs); tag ids are this app's
 * tag ids.
 */
import { addYears } from "date-fns";
import { fromZonedTime } from "date-fns-tz";
import { z } from "zod";

import { isValidTimeZone } from "@/lib/dates";

export const MAX_PROFILES_PER_REQUEST = 100;
export const PROFILE_PAGE_SIZE = 1000;
export const POST_PAGE_SIZE = 50;
export const MAX_RESULTS = 10_000;

export class AnalyticsRequestError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "AnalyticsRequestError";
  }
}

const FILTER = /^([a-z_.]+)\.(eq|neq|in)\(([\s\S]*)\)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/;

export interface ParsedFilter {
  field: string;
  op: "eq" | "neq" | "in";
  values: string[];
}

export function parseFilter(raw: string): ParsedFilter {
  const match = FILTER.exec(raw.trim());
  if (!match) {
    throw new AnalyticsRequestError(
      `Can't read the filter “${raw}”. Use <field>.<eq|neq|in>(…).`,
      "filters",
    );
  }
  const [, field, op, body] = match as unknown as [
    string,
    string,
    ParsedFilter["op"],
    string,
  ];
  const values =
    op === "in"
      ? [body.trim()]
      : body
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
  if (values.length === 0) {
    throw new AnalyticsRequestError(`“${raw}” has no values.`, "filters");
  }
  return { field, op, values };
}

export interface TimeRange {
  /** Inclusive start. */
  from: Date;
  /** Exclusive end. */
  to: Date;
}

/**
 * A point in time from a filter value. Dates (and times without an offset)
 * are read in `timeZone`; the doc: "Dates without timestamps are
 * interpreted as midnight of that date".
 */
function instant(value: string, timeZone: string): Date {
  if (DATE_ONLY.test(value))
    return fromZonedTime(`${value}T00:00:00`, timeZone);
  if (!DATE_TIME.test(value)) {
    throw new AnalyticsRequestError(
      `“${value}” isn't a date or time.`,
      "filters",
    );
  }
  const hasOffset = /(Z|[+-]\d{2}:\d{2})$/.test(value);
  const date = hasOffset ? new Date(value) : fromZonedTime(value, timeZone);
  if (Number.isNaN(date.getTime())) {
    throw new AnalyticsRequestError(
      `“${value}” isn't a date or time.`,
      "filters",
    );
  }
  return date;
}

/** "a..b" (end included) or "a...b" (end excluded). */
export function parseRange(body: string, timeZone = "UTC"): TimeRange {
  const exclusive = body.indexOf("...");
  const inclusive = body.indexOf("..");
  if (inclusive < 0) {
    throw new AnalyticsRequestError(
      `“${body}” isn't a range. Use start..end (end included) or start...end (end excluded).`,
      "filters",
    );
  }
  const excludesEnd = exclusive === inclusive;
  const [a, b] = excludesEnd
    ? [body.slice(0, exclusive), body.slice(exclusive + 3)]
    : [body.slice(0, inclusive), body.slice(inclusive + 2)];
  const from = instant(a!.trim(), timeZone);
  let to = instant(b!.trim(), timeZone);
  if (!excludesEnd) {
    // "Inclusive of the end value": a whole day for a date, else 1 ms.
    to = DATE_ONLY.test(b!.trim())
      ? fromZonedTime(`${nextDay(b!.trim())}T00:00:00`, timeZone)
      : new Date(to.getTime() + 1);
  }
  if (to <= from) {
    throw new AnalyticsRequestError(
      "The range ends before it starts.",
      "filters",
    );
  }
  return { from, to };
}

function nextDay(date: string) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** Days in a reporting period as "YYYY-MM-DD" (inclusive bounds). */
export interface DayRange {
  start: string;
  end: string;
}

/**
 * The doc's reporting_period: dates as the network reports them (no time
 * zone conversion). ".." includes the end date, "..." excludes it.
 */
export function parseReportingPeriod(body: string): DayRange {
  const exclusive = body.includes("...");
  const [a, b] = body.split(exclusive ? "..." : "..").map((s) => s.trim());
  if (!a || !b || !DATE_ONLY.test(a) || !DATE_ONLY.test(b)) {
    throw new AnalyticsRequestError(
      "reporting_period needs dates: reporting_period.in(YYYY-MM-DD..YYYY-MM-DD).",
      "filters",
    );
  }
  const end = exclusive
    ? new Date(Date.parse(`${b}T00:00:00Z`) - 86_400_000)
        .toISOString()
        .slice(0, 10)
    : b;
  if (end < a) {
    throw new AnalyticsRequestError(
      "The reporting period ends before it starts.",
      "filters",
    );
  }
  return { start: a, end };
}

function assertWithinYear(from: Date, toExclusive: Date, label: string) {
  if (toExclusive > addYears(from, 1)) {
    throw new AnalyticsRequestError(
      `${label} can be at most 1 year.`,
      "filters",
    );
  }
}

function profileIds(filter: ParsedFilter | undefined) {
  if (!filter || filter.op !== "eq") {
    throw new AnalyticsRequestError(
      "customer_profile_id.eq(…) is required.",
      "filters",
    );
  }
  const ids = [...new Set(filter.values)];
  if (ids.some((id) => !UUID.test(id))) {
    throw new AnalyticsRequestError("Profile ids must be UUIDs.", "filters");
  }
  if (ids.length > MAX_PROFILES_PER_REQUEST) {
    throw new AnalyticsRequestError(
      `At most ${MAX_PROFILES_PER_REQUEST} profiles per request.`,
      "filters",
    );
  }
  return ids;
}

const baseSchema = z.object({
  filters: z.array(z.string()).min(1),
  metrics: z.array(z.string().min(1)).min(1).max(500),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_RESULTS).optional(),
});

function parseBase(input: unknown) {
  const parsed = baseSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AnalyticsRequestError(
      issue?.message ?? "Invalid request.",
      String(issue?.path[0] ?? ""),
    );
  }
  const filters = parsed.data.filters.map(parseFilter);
  const byField = new Map<string, ParsedFilter[]>();
  for (const f of filters) {
    byField.set(f.field, [...(byField.get(f.field) ?? []), f]);
  }
  return { ...parsed.data, byField };
}

export interface ProfileAnalyticsRequest {
  profileIds: string[];
  period: DayRange;
  metrics: string[];
  page: number;
  limit: number;
}

/** The Owned Profile Analytics request. */
export function parseProfileAnalyticsRequest(
  input: unknown,
): ProfileAnalyticsRequest {
  const base = parseBase(input);
  for (const field of base.byField.keys()) {
    if (!["customer_profile_id", "reporting_period"].includes(field)) {
      throw new AnalyticsRequestError(
        `Unknown profile filter “${field}”.`,
        "filters",
      );
    }
  }
  const ids = profileIds(base.byField.get("customer_profile_id")?.[0]);
  const periodFilter = base.byField.get("reporting_period")?.[0];
  if (!periodFilter || periodFilter.op !== "in") {
    throw new AnalyticsRequestError(
      "reporting_period.in(…) is required.",
      "filters",
    );
  }
  const period = parseReportingPeriod(periodFilter.values[0]!);
  assertWithinYear(
    new Date(`${period.start}T00:00:00Z`),
    new Date(Date.parse(`${period.end}T00:00:00Z`) + 86_400_000),
    "The reporting period",
  );
  return {
    profileIds: ids,
    period,
    metrics: [...new Set(base.metrics)],
    page: base.page ?? 1,
    limit: base.limit ?? PROFILE_PAGE_SIZE,
  };
}

/** Message fields the posts request can return (the doc's names). */
export const POST_FIELDS = [
  "guid",
  "customer_profile_id",
  "network",
  "post_type",
  "content_category",
  "created_time",
  "text",
  "title",
  "perma_link",
  "from.name",
  "from.screen_name",
  "hashtags",
  "internal.tags.id",
  "internal.sent_by.id",
  "internal.sent_by.email",
] as const;
export type PostField = (typeof POST_FIELDS)[number];

export const POST_SORT_FIELDS = ["created_time", "guid"] as const;

export interface PostSort {
  /** created_time, guid, or a requested metric. */
  field: string;
  direction: "asc" | "desc";
}

export interface PostAnalyticsRequest {
  profileIds: string[];
  createdTime: TimeRange;
  tagIds: string[];
  guids: { eq: string[]; neq: string[] };
  metrics: string[];
  fields: PostField[];
  sort: PostSort[];
  timeZone: string;
  page: number;
  limit: number;
}

const postExtraSchema = z.object({
  fields: z.array(z.string()).optional(),
  sort: z.array(z.string()).optional(),
  timezone: z.string().optional(),
});

/** The Post Analytics request. */
export function parsePostAnalyticsRequest(
  input: unknown,
): PostAnalyticsRequest {
  const base = parseBase(input);
  const extra = postExtraSchema.safeParse(input);
  if (!extra.success) {
    throw new AnalyticsRequestError("Invalid fields, sort or timezone.");
  }
  const timeZone = extra.data.timezone ?? "UTC";
  if (!isValidTimeZone(timeZone)) {
    throw new AnalyticsRequestError(
      `Unknown time zone “${timeZone}”.`,
      "timezone",
    );
  }
  for (const field of base.byField.keys()) {
    if (
      ![
        "customer_profile_id",
        "created_time",
        "internal.tags.id",
        "guid",
      ].includes(field)
    ) {
      throw new AnalyticsRequestError(
        `Unknown post filter “${field}”.`,
        "filters",
      );
    }
  }
  const ids = profileIds(base.byField.get("customer_profile_id")?.[0]);
  const created = base.byField.get("created_time")?.[0];
  if (!created || created.op !== "in") {
    throw new AnalyticsRequestError(
      "created_time.in(…) is required.",
      "filters",
    );
  }
  const createdTime = parseRange(created.values[0]!, timeZone);
  const tags = base.byField.get("internal.tags.id")?.[0];
  if (tags && tags.op !== "eq") {
    throw new AnalyticsRequestError("Use internal.tags.id.eq(…).", "filters");
  }
  if (tags?.values.some((id) => !UUID.test(id))) {
    throw new AnalyticsRequestError("Tag ids must be UUIDs.", "filters");
  }
  const guids = { eq: [] as string[], neq: [] as string[] };
  for (const g of base.byField.get("guid") ?? []) {
    if (g.op === "in") {
      // The doc lists guid.in(a, b) alongside guid.eq(a, b).
      guids.eq.push(
        ...g.values[0]!.split(",")
          .map((v) => v.trim())
          .filter(Boolean),
      );
    } else {
      guids[g.op].push(...g.values);
    }
  }

  const fields = [...new Set(extra.data.fields ?? ["guid"])];
  for (const f of fields) {
    if (!(POST_FIELDS as readonly string[]).includes(f)) {
      throw new AnalyticsRequestError(`Unknown field “${f}”.`, "fields");
    }
  }
  const metrics = [...new Set(base.metrics)];
  const sort = (extra.data.sort ?? ["created_time:desc"]).map((s) => {
    const [field, direction] = s.split(":");
    if (
      !field ||
      (direction !== "asc" && direction !== "desc") ||
      !(
        (POST_SORT_FIELDS as readonly string[]).includes(field) ||
        metrics.includes(field)
      )
    ) {
      throw new AnalyticsRequestError(
        `Can't sort by “${s}”. Use <field>:<asc|desc> with created_time, guid or a requested metric.`,
        "sort",
      );
    }
    return { field, direction } as PostSort;
  });

  return {
    profileIds: ids,
    createdTime,
    tagIds: [...new Set(tags?.values ?? [])],
    guids,
    metrics,
    fields: fields as PostField[],
    sort,
    timeZone,
    page: base.page ?? 1,
    limit: base.limit ?? POST_PAGE_SIZE,
  };
}

export interface Paging {
  current_page: number;
  total_pages: number;
}

/**
 * The page's slice of `total` results (capped at 10,000). A page past the
 * last one is an error (the doc: HTTP 400); an empty result has 1 page.
 */
export function pageSlice(total: number, page: number, limit: number) {
  const capped = Math.min(total, MAX_RESULTS);
  const totalPages = Math.max(1, Math.ceil(capped / limit));
  if (page > totalPages) {
    throw new AnalyticsRequestError(
      `Page ${page} is past the last page (${totalPages}).`,
      "page",
    );
  }
  const start = (page - 1) * limit;
  return {
    start,
    end: Math.min(start + limit, capped),
    paging: { current_page: page, total_pages: totalPages } satisfies Paging,
  };
}
