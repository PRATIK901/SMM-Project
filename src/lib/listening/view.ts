/**
 * The Listening pages' controls, kept in the URL, turned into the doc's
 * filter strings. The pages then send them through the same request parser
 * as the API (src/lib/listening/request.ts). Safe for client and server.
 *
 * URL parameters:
 * - from, to: dates (YYYY-MM-DD) in the user's time zone, both included;
 *   default the last 30 days up to today.
 * - networks, sentiments: comma-separated.
 * - source: all | public | connected (the doc's "Filtering by Data Source").
 * - reposts=1: the doc's scale_metrics_with_reposts (Bluesky only).
 * - q: a text search (text.match).
 * - f: extra filter strings in the doc's syntax, one per line.
 */
import { formatInTimeZone } from "date-fns-tz";

import {
  DATA_SOURCES,
  type DataSource,
  LISTENING_NETWORKS,
  SENTIMENTS,
} from "./fields";
import {
  createdTimeFilter,
  dataSourceFilters,
  eqFilter,
  ListeningFilterError,
  parseFilter,
} from "./filters";

export const DEFAULT_VIEW_DAYS = 30;
/** Longest period the pages show (an app limit, to keep charts readable). */
export const MAX_VIEW_DAYS = 366;

export interface ListeningViewParams {
  from: string;
  to: string;
  networks: string[];
  sentiments: string[];
  source: DataSource;
  reposts: boolean;
  q: string;
  advanced: string[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  return (
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000 +
    1
  );
}

function list(value: string | undefined, allowed: readonly string[]) {
  return (value ?? "")
    .split(",")
    .map((v) => v.trim().toUpperCase())
    .filter((v) => allowed.includes(v));
}

/** Reads the URL parameters, filling defaults. `error` explains bad dates. */
export function readViewParams(
  params: Record<string, string>,
  now: Date,
  timeZone: string,
): { view: ListeningViewParams; error: string | null } {
  const today = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  let to = params.to && DATE.test(params.to) ? params.to : today;
  let from =
    params.from && DATE.test(params.from)
      ? params.from
      : shiftDate(to, -(DEFAULT_VIEW_DAYS - 1));
  let error: string | null = null;
  if (from > to) {
    error = "The period ends before it starts; showing the last 30 days.";
    to = today;
    from = shiftDate(to, -(DEFAULT_VIEW_DAYS - 1));
  } else if (daysBetween(from, to) > MAX_VIEW_DAYS) {
    error = `Pick at most ${MAX_VIEW_DAYS} days; showing the last ${MAX_VIEW_DAYS} up to ${to}.`;
    from = shiftDate(to, -(MAX_VIEW_DAYS - 1));
  }
  const source = (DATA_SOURCES as readonly string[]).includes(
    params.source ?? "",
  )
    ? (params.source as DataSource)
    : "all";
  return {
    view: {
      from,
      to,
      networks: list(params.networks, LISTENING_NETWORKS),
      sentiments: list(params.sentiments, SENTIMENTS),
      source,
      reposts: params.reposts === "1",
      q: (params.q ?? "").trim(),
      advanced: (params.f ?? "")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    },
    error,
  };
}

/** Checks the extra filter lines with the shared parser; returns the first problem. */
export function checkAdvancedFilters(
  lines: readonly string[],
  timeZone: string,
): string | null {
  for (const line of lines) {
    try {
      parseFilter(line, { timeZone });
    } catch (error) {
      if (error instanceof ListeningFilterError) return error.message;
      throw error;
    }
  }
  return null;
}

/** A free-text search as text.match(…): parentheses can't be part of it. */
function searchFilter(q: string) {
  const cleaned = q.replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  return cleaned ? `text.match(${cleaned})` : null;
}

/**
 * The doc's filter strings for the view. `profileIds` are the workspace's
 * profile ids (for the data-source filter).
 */
export function viewFilterStrings(
  view: ListeningViewParams,
  profileIds: readonly string[],
): string[] {
  const search = searchFilter(view.q);
  return [
    // `...` excludes the end: midnight after the last day.
    createdTimeFilter(view.from, shiftDate(view.to, 1)),
    ...(view.networks.length > 0 ? [eqFilter("network", view.networks)] : []),
    ...(view.sentiments.length > 0
      ? [
          eqFilter(
            "sentiment",
            view.sentiments.map((s) => s.toLowerCase()),
          ),
        ]
      : []),
    ...dataSourceFilters(view.source, profileIds),
    ...(search ? [search] : []),
    ...view.advanced,
  ];
}

/** Day buckets for up to 92 days, months beyond. */
export function trendDimension(view: ListeningViewParams) {
  return daysBetween(view.from, view.to) > 92
    ? ("created_time.by(month)" as const)
    : ("created_time.by(day)" as const);
}

/** Every day (or month) in the view, for charts with gaps filled. */
export function viewBuckets(
  view: ListeningViewParams,
  by: "created_time.by(day)" | "created_time.by(month)",
): string[] {
  const out: string[] = [];
  if (by === "created_time.by(day)") {
    for (let d = view.from; d <= view.to; d = shiftDate(d, 1)) out.push(d);
  } else {
    let [y, m] = view.from.slice(0, 7).split("-").map(Number) as [
      number,
      number,
    ];
    const last = view.to.slice(0, 7);
    for (;;) {
      const key = `${y}-${String(m).padStart(2, "0")}`;
      if (key > last) break;
      out.push(key);
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
  }
  return out;
}
