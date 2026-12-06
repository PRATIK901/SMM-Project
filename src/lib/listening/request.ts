/**
 * Listening requests in the doc's shape ("Requests - Listening Endpoints"),
 * checked the same way for the Listening pages and the API. Safe for client
 * and server.
 *
 * { filters, metrics, fields, page, limit, sort, timezone, dimensions,
 *   scale_metrics_with_reposts }
 *
 * - Topic Messages: at least one field; page (1-indexed) and limit (max
 *   100, default 50); sort defaults to created_time:desc.
 * - Topic Metrics: at least one metric; optional dimensions; no paging,
 *   one response; `limit` caps the rows returned.
 */
import { z } from "zod";

import { isValidTimeZone } from "@/lib/dates";

import {
  LISTENING_DIMENSIONS,
  LISTENING_MAX_PAGE_SIZE,
  LISTENING_MESSAGE_FIELD_KEYS,
  LISTENING_PAGE_SIZE,
  type ListeningDimension,
  type ListeningMessageField,
  TOPIC_METRIC_ALIASES,
  TOPIC_METRIC_KEYS,
  type TopicMetric,
} from "./fields";
import {
  type FilterGroup,
  ListeningFilterError,
  parseFilters,
} from "./filters";

export class ListeningRequestError extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
    this.name = "ListeningRequestError";
  }
}

/** Most rows a metrics request returns (an app safety cap). */
export const MAX_METRIC_ROWS = 10_000;

const baseSchema = z.object({
  filters: z.array(z.string()).max(50).default([]),
  metrics: z.array(z.string().min(1)).max(50).default([]),
  timezone: z.string().optional(),
  scale_metrics_with_reposts: z.boolean().optional(),
});

function issue(error: z.ZodError): ListeningRequestError {
  const first = error.issues[0];
  return new ListeningRequestError(
    first?.message ?? "Invalid request.",
    String(first?.path[0] ?? ""),
  );
}

function parseTimeZone(value: string | undefined) {
  const timeZone = value ?? "UTC";
  if (!isValidTimeZone(timeZone)) {
    throw new ListeningRequestError(
      `Unknown time zone “${timeZone}”.`,
      "timezone",
    );
  }
  return timeZone;
}

function parseMetricKeys(raw: string[]): TopicMetric[] {
  const keys = raw.map((m) => TOPIC_METRIC_ALIASES[m] ?? m);
  for (const key of keys) {
    if (!(TOPIC_METRIC_KEYS as string[]).includes(key)) {
      throw new ListeningRequestError(
        `Unknown metric “${key}”. Use ${TOPIC_METRIC_KEYS.join(", ")}.`,
        "metrics",
      );
    }
  }
  return [...new Set(keys)] as TopicMetric[];
}

function parseFilterStrings(raw: string[], timeZone: string): FilterGroup[] {
  try {
    return parseFilters(raw, { timeZone });
  } catch (error) {
    if (error instanceof ListeningFilterError) {
      throw new ListeningRequestError(error.message, "filters");
    }
    throw error;
  }
}

export interface ListeningSort {
  field: "created_time" | TopicMetric;
  direction: "asc" | "desc";
}

function parseSort(
  raw: string[] | undefined,
  allowed: readonly string[],
  fallback: string,
): ListeningSort[] {
  return (raw && raw.length > 0 ? raw : [fallback]).map((s) => {
    const [field, direction] = s.split(":").map((p) => p.trim());
    const key = field ? (TOPIC_METRIC_ALIASES[field] ?? field) : "";
    if (
      !key ||
      (direction !== "asc" && direction !== "desc") ||
      !allowed.includes(key)
    ) {
      throw new ListeningRequestError(
        `Can't sort by “${s}”. Use <field>:<asc|desc> with ${allowed.join(", ")}.`,
        "sort",
      );
    }
    return { field: key, direction } as ListeningSort;
  });
}

export interface ListeningMessagesRequest {
  filters: FilterGroup[];
  fields: ListeningMessageField[];
  metrics: TopicMetric[];
  sort: ListeningSort[];
  timeZone: string;
  page: number;
  limit: number;
  scaleMetricsWithReposts: boolean;
}

const messagesSchema = baseSchema.extend({
  fields: z
    .array(z.string())
    .min(1, "At least one field is required.")
    .max(LISTENING_MESSAGE_FIELD_KEYS.length),
  sort: z.array(z.string()).max(5).optional(),
  page: z.coerce.number().int().min(1, "page starts at 1.").optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(
      LISTENING_MAX_PAGE_SIZE,
      `limit can be at most ${LISTENING_MAX_PAGE_SIZE}.`,
    )
    .optional(),
});

/** Per-message values of the Topic Metrics (sortable on the messages list). */
export const MESSAGE_SORT_FIELDS = ["created_time", ...TOPIC_METRIC_KEYS];

/** The Topic Messages request. */
export function parseListeningMessagesRequest(
  input: unknown,
): ListeningMessagesRequest {
  const parsed = messagesSchema.safeParse(input);
  if (!parsed.success) throw issue(parsed.error);
  const data = parsed.data;
  const timeZone = parseTimeZone(data.timezone);
  const fields = [...new Set(data.fields)];
  for (const f of fields) {
    if (!(LISTENING_MESSAGE_FIELD_KEYS as string[]).includes(f)) {
      throw new ListeningRequestError(`Unknown field “${f}”.`, "fields");
    }
  }
  return {
    filters: parseFilterStrings(data.filters, timeZone),
    fields: fields as ListeningMessageField[],
    metrics: parseMetricKeys(data.metrics),
    sort: parseSort(data.sort, MESSAGE_SORT_FIELDS, "created_time:desc"),
    timeZone,
    page: data.page ?? 1,
    limit: data.limit ?? LISTENING_PAGE_SIZE,
    scaleMetricsWithReposts: data.scale_metrics_with_reposts ?? false,
  };
}

export interface ListeningMetricsRequest {
  filters: FilterGroup[];
  metrics: TopicMetric[];
  dimensions: ListeningDimension[];
  /** Sort rows by a metric or a dimension's key; default: dimensions ascending. */
  sort: { field: string; direction: "asc" | "desc" }[];
  timeZone: string;
  limit: number | null;
  scaleMetricsWithReposts: boolean;
}

const metricsSchema = baseSchema.extend({
  metrics: z
    .array(z.string().min(1))
    .min(1, "At least one metric is required.")
    .max(50),
  dimensions: z.array(z.string()).max(3, "At most 3 dimensions.").optional(),
  sort: z.array(z.string()).max(5).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_METRIC_ROWS).optional(),
});

/** The Topic Metrics request. */
export function parseListeningMetricsRequest(
  input: unknown,
): ListeningMetricsRequest {
  const parsed = metricsSchema.safeParse(input);
  if (!parsed.success) throw issue(parsed.error);
  const data = parsed.data;
  const timeZone = parseTimeZone(data.timezone);
  const dimensions = [...new Set(data.dimensions ?? [])];
  for (const d of dimensions) {
    if (!(LISTENING_DIMENSIONS as readonly string[]).includes(d)) {
      throw new ListeningRequestError(
        `Unknown dimension “${d}”. Use ${LISTENING_DIMENSIONS.join(", ")}.`,
        "dimensions",
      );
    }
  }
  if (
    dimensions.includes("created_time.by(day)") &&
    dimensions.includes("created_time.by(month)")
  ) {
    throw new ListeningRequestError(
      "Use created_time.by(day) or created_time.by(month), not both.",
      "dimensions",
    );
  }
  const metrics = parseMetricKeys(data.metrics);
  const dimensionKeys = (dimensions as ListeningDimension[]).map((d) =>
    d.startsWith("created_time.") ? "created_time" : d,
  );
  return {
    filters: parseFilterStrings(data.filters, timeZone),
    metrics,
    dimensions: dimensions as ListeningDimension[],
    sort: data.sort
      ? parseSort(data.sort, [...dimensionKeys, ...metrics], "")
      : [],
    timeZone,
    limit: data.limit ?? null,
    scaleMetricsWithReposts: data.scale_metrics_with_reposts ?? false,
  };
}

export interface ListeningPaging {
  current_page: number;
  total_pages: number;
}

/**
 * The page's slice of `total` messages. A page past the last one is an
 * error (the doc: HTTP 400); no results is one empty page.
 */
export function listeningPage(total: number, page: number, limit: number) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  if (page > totalPages) {
    throw new ListeningRequestError(
      `Page ${page} is past the last page (${totalPages}).`,
      "page",
    );
  }
  return {
    offset: (page - 1) * limit,
    paging: {
      current_page: page,
      total_pages: totalPages,
    } satisfies ListeningPaging,
  };
}
