/**
 * Parser for the doc's Listening filter strings ("Filters - Listening
 * Endpoints"). One parser for the Listening pages and the API, safe for
 * client and server. It only reads and checks the strings; the server turns
 * the result into SQL (src/server/services/listening/sql.ts).
 *
 *   <field>.<operator>(<values>)
 *
 * Operators (the doc's table):
 * - gt, gte, lt, lte: compare with one number or date.
 * - in: a range; `a..b` includes the end value, `a...b` doesn't. Dates
 *   and timestamps are accepted, and "dates without timestamps are
 *   interpreted as midnight of that date". `…` (one character, as in the
 *   doc's example) is read as `...`.
 * - eq: one or more comma-separated values; matches data with at least one.
 * - neq: the opposite of eq.
 * - exists: true or false — the field has a value (or not).
 * - match: a text search. Space-separated terms must all match; `OR`
 *   between terms matches any; quotes wrap a phrase (straight or curly).
 *
 * Several filters in the request's array must all hold (AND). The doc's
 * example also puts two filters in one string, comma-separated
 * ("explicit_label.exists(false), explicit_label.eq(false)"); that only
 * makes sense as "either", so filters in one string are combined with OR.
 *
 * Dates and times without an offset are read in the request's time zone
 * (the doc: "Timezone arguments only impact date/time-related filters").
 */
import { fromZonedTime } from "date-fns-tz";

import {
  FILTER_FIELDS,
  type FilterField,
  type FilterFieldKind,
  LISTENING_CONTENT_CATEGORIES,
  LISTENING_NETWORKS,
  SENTIMENTS,
  TOPIC_METRIC_ALIASES,
} from "./fields";

export class ListeningFilterError extends Error {
  constructor(
    message: string,
    /** The filter string the problem is in. */
    readonly filter?: string,
  ) {
    super(message);
    this.name = "ListeningFilterError";
  }
}

export const FILTER_OPERATORS = [
  "gt",
  "gte",
  "lt",
  "lte",
  "in",
  "eq",
  "neq",
  "exists",
  "match",
] as const;
export type FilterOperator = (typeof FILTER_OPERATORS)[number];

const OPERATORS_BY_KIND: Record<FilterFieldKind, readonly FilterOperator[]> = {
  number: ["gt", "gte", "lt", "lte", "in", "eq", "neq", "exists"],
  date: ["gt", "gte", "lt", "lte", "in", "exists"],
  string: ["eq", "neq", "exists", "match"],
  text: ["match", "exists"],
  list: ["eq", "neq", "exists"],
  enum: ["eq", "neq", "exists"],
  boolean: ["eq", "neq", "exists"],
};

/** `visual_media` is a list of maps: only exists() means something. */
const ONLY_EXISTS = new Set<FilterField>(["visual_media"]);

export function operatorsFor(field: FilterField): readonly FilterOperator[] {
  return ONLY_EXISTS.has(field)
    ? ["exists"]
    : OPERATORS_BY_KIND[FILTER_FIELDS[field]];
}

export type FilterScalar = number | Date;

/** A term of a match() search: a word or a phrase. */
export type MatchTerm = string;
/** Groups joined by OR; terms in a group joined by AND. */
export type MatchQuery = MatchTerm[][];

export type FilterClause =
  | {
      field: FilterField;
      op: "gt" | "gte" | "lt" | "lte";
      value: FilterScalar;
    }
  | {
      field: FilterField;
      op: "in";
      from: FilterScalar;
      to: FilterScalar;
      /** `..` (true) or `...` (false). */
      includeEnd: boolean;
    }
  | {
      field: FilterField;
      op: "eq" | "neq";
      values: (string | number | boolean)[];
    }
  | { field: FilterField; op: "exists"; value: boolean }
  | { field: FilterField; op: "match"; query: MatchQuery };

/** One filter string: its clauses joined by OR. */
export interface FilterGroup {
  source: string;
  anyOf: FilterClause[];
}

export interface ParseOptions {
  /** IANA zone for dates without an offset. Default UTC. */
  timeZone?: string;
}

const CLAUSE =
  /^([a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)*)\.([a-z]+)\(([\s\S]*)\)$/i;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?$/;
const NUMBER = /^-?\d+(?:\.\d+)?$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Curly quotes and the ellipsis character, as the doc prints them. */
function normalise(raw: string) {
  return raw
    .replace(/[“”„‟]/g, '"')
    .replace(/…/g, "...")
    .trim();
}

/**
 * Splits at `separator` outside parentheses and quotes. Throws on
 * unbalanced parentheses or an unclosed quote.
 */
function splitTopLevel(text: string, separator: string, source: string) {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth < 0) {
        throw new ListeningFilterError(
          `“${source}” has a “)” without a “(”.`,
          source,
        );
      }
    } else if (ch === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  if (quoted) {
    throw new ListeningFilterError(
      `“${source}” has an unclosed quote.`,
      source,
    );
  }
  if (depth !== 0) {
    throw new ListeningFilterError(`“${source}” is missing a “)”.`, source);
  }
  parts.push(text.slice(start));
  return parts.map((p) => p.trim());
}

function unquote(value: string) {
  return value.length >= 2 && value.startsWith('"') && value.endsWith('"')
    ? value.slice(1, -1)
    : value;
}

/** A point in time: a date is midnight of that date in `timeZone`. */
function parseInstant(value: string, timeZone: string, source: string): Date {
  let date: Date | null = null;
  if (DATE_ONLY.test(value)) {
    date = fromZonedTime(`${value}T00:00:00`, timeZone);
  } else if (DATE_TIME.test(value)) {
    const hasOffset = /(?:Z|[+-]\d{2}:?\d{2})$/.test(value);
    date = hasOffset ? new Date(value) : fromZonedTime(value, timeZone);
  }
  if (!date || Number.isNaN(date.getTime())) {
    throw new ListeningFilterError(
      `“${value}” isn't a date (YYYY-MM-DD) or time (YYYY-MM-DDThh:mm:ss).`,
      source,
    );
  }
  return date;
}

function parseNumber(value: string, source: string): number {
  if (!NUMBER.test(value)) {
    throw new ListeningFilterError(`“${value}” isn't a number.`, source);
  }
  return Number(value);
}

function parseScalar(
  kind: FilterFieldKind,
  value: string,
  timeZone: string,
  source: string,
): FilterScalar {
  return kind === "date"
    ? parseInstant(value, timeZone, source)
    : parseNumber(value, source);
}

function parseBoolean(value: string, source: string): boolean {
  const v = value.toLowerCase();
  if (v === "true") return true;
  if (v === "false") return false;
  throw new ListeningFilterError(`Use true or false, not “${value}”.`, source);
}

function enumValue(field: FilterField, value: string, source: string) {
  const upper = value.toUpperCase();
  const allowed: readonly string[] =
    field === "network"
      ? LISTENING_NETWORKS
      : field === "sentiment"
        ? SENTIMENTS
        : LISTENING_CONTENT_CATEGORIES;
  if (!allowed.includes(upper)) {
    const hint =
      field === "network" && ["TWITTER", "X"].includes(upper)
        ? " X data isn't available for listening."
        : "";
    throw new ListeningFilterError(
      `“${value}” isn't a ${field.replace("_", " ")} value. Use ${allowed.join(", ")}.${hint}`,
      source,
    );
  }
  return upper;
}

/** Values of eq / neq, typed for the field. */
function parseValues(
  field: FilterField,
  body: string,
  source: string,
): (string | number | boolean)[] {
  const raw = splitTopLevel(body, ",", source)
    .map(unquote)
    .filter((v) => v !== "");
  if (raw.length === 0) {
    throw new ListeningFilterError(`“${source}” has no values.`, source);
  }
  const kind = FILTER_FIELDS[field];
  const values = raw.map((v) => {
    switch (kind) {
      case "number":
        return parseNumber(v, source);
      case "boolean":
        return parseBoolean(v, source);
      case "enum":
        return enumValue(field, v, source);
      default:
        if (field === "hashtags") return v.replace(/^#/, "");
        if (field === "visual_media.media_type") return v.toUpperCase();
        return v;
    }
  });
  if (
    (field === "profile" || field === "document.theme_ids") &&
    values.some((v) => !UUID.test(String(v)))
  ) {
    throw new ListeningFilterError(
      `${field === "profile" ? "Profile" : "Theme"} ids must be ids from this workspace (UUIDs).`,
      source,
    );
  }
  return [...new Set(values)];
}

/**
 * A match() body: words and "quoted phrases"; `OR` between terms starts a
 * new alternative. Commas count as spaces.
 */
export function parseMatchQuery(body: string, source = body): MatchQuery {
  const tokens = [...normalise(body).matchAll(/"([^"]*)"|([^\s,"]+)/g)];
  const groups: MatchTerm[][] = [[]];
  for (const token of tokens) {
    const phrase = token[1];
    const word = token[2];
    if (phrase === undefined && word === "OR") {
      groups.push([]);
      continue;
    }
    const term = (phrase ?? word ?? "").trim().replace(/\s+/g, " ");
    if (term) groups[groups.length - 1]!.push(term);
  }
  if (groups.some((g) => g.length === 0)) {
    throw new ListeningFilterError(
      groups.length > 1
        ? `“${source}”: put a term on both sides of OR.`
        : `“${source}” has no search terms.`,
      source,
    );
  }
  return groups;
}

function resolveField(name: string, source: string): FilterField {
  const field = (TOPIC_METRIC_ALIASES[name] ?? name) as FilterField;
  if (!(field in FILTER_FIELDS)) {
    throw new ListeningFilterError(`“${name}” can't be filtered on.`, source);
  }
  return field;
}

/** One `<field>.<op>(…)` clause. */
export function parseClause(
  raw: string,
  options: ParseOptions = {},
): FilterClause {
  const source = normalise(raw);
  const timeZone = options.timeZone ?? "UTC";
  const match = CLAUSE.exec(source);
  if (!match) {
    throw new ListeningFilterError(
      `Can't read “${source}”. Write <field>.<operator>(<values>), e.g. likes.gt(10).`,
      source,
    );
  }
  const [, name, opName, rawBody] = match as unknown as [
    string,
    string,
    string,
    string,
  ];
  const op = opName.toLowerCase() as FilterOperator;
  if (!(FILTER_OPERATORS as readonly string[]).includes(op)) {
    throw new ListeningFilterError(
      `“${opName}” isn't an operator. Use ${FILTER_OPERATORS.join(", ")}.`,
      source,
    );
  }
  const field = resolveField(name, source);
  const allowed = operatorsFor(field);
  if (!allowed.includes(op)) {
    throw new ListeningFilterError(
      `${field} can't use ${op}(); it takes ${allowed.join(", ")}.`,
      source,
    );
  }
  const body = rawBody.trim();
  if (body === "") {
    throw new ListeningFilterError(`“${source}” has no value.`, source);
  }
  const kind = FILTER_FIELDS[field];

  switch (op) {
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      return { field, op, value: parseScalar(kind, body, timeZone, source) };
    case "in": {
      const exclusive = body.indexOf("...");
      const inclusive = body.indexOf("..");
      if (inclusive < 0) {
        throw new ListeningFilterError(
          `“${source}” needs a range: start..end (end included) or start...end (end excluded).`,
          source,
        );
      }
      const includeEnd = exclusive !== inclusive;
      const cut = includeEnd ? inclusive : exclusive;
      const a = body.slice(0, cut).trim();
      const b = body.slice(cut + (includeEnd ? 2 : 3)).trim();
      if (!a || !b) {
        throw new ListeningFilterError(
          `“${source}” needs both a start and an end.`,
          source,
        );
      }
      const from = parseScalar(kind, a, timeZone, source);
      const to = parseScalar(kind, b, timeZone, source);
      if (+to < +from || (+to === +from && !includeEnd)) {
        throw new ListeningFilterError(
          `“${source}” ends before it starts.`,
          source,
        );
      }
      return { field, op, from, to, includeEnd };
    }
    case "eq":
    case "neq":
      return { field, op, values: parseValues(field, body, source) };
    case "exists":
      return { field, op, value: parseBoolean(body, source) };
    case "match":
      return { field, op, query: parseMatchQuery(body, source) };
  }
}

/** One filter string: one clause, or several joined by OR. */
export function parseFilter(
  raw: string,
  options: ParseOptions = {},
): FilterGroup {
  const source = normalise(raw);
  if (!source) throw new ListeningFilterError("A filter is empty.", raw);
  const parts = splitTopLevel(source, ",", source).filter(Boolean);
  return {
    source,
    anyOf: parts.map((part) => {
      try {
        return parseClause(part, options);
      } catch (error) {
        if (error instanceof ListeningFilterError && parts.length > 1) {
          throw new ListeningFilterError(error.message, source);
        }
        throw error;
      }
    }),
  };
}

/** The request's `filters` array: every group must hold (AND). */
export function parseFilters(
  raw: readonly string[],
  options: ParseOptions = {},
): FilterGroup[] {
  return raw.map((f) => parseFilter(f, options));
}

// ---------------------------------------------------------------------------
// Writing filter strings (the Listening pages build them from controls).
// ---------------------------------------------------------------------------

/** Quotes a value if it has a comma, quote, parenthesis or space. */
export function quoteValue(value: string): string {
  return /[\s,()"]/.test(value) ? `"${value.replaceAll('"', "")}"` : value;
}

export function eqFilter(field: FilterField, values: readonly string[]) {
  return `${field}.eq(${values.map(quoteValue).join(",")})`;
}

export function neqFilter(field: FilterField, values: readonly string[]) {
  return `${field}.neq(${values.map(quoteValue).join(",")})`;
}

/** created_time.in(a...b): `to` excluded. */
export function createdTimeFilter(from: string, to: string) {
  return `created_time.in(${from}...${to})`;
}

/**
 * The doc's "Filtering by Data Source":
 * - all: no profile filter (public and connected);
 * - public only: profile.neq(<every connected profile id>);
 * - connected only: profile.eq(<every connected profile id>).
 * With no connected profiles, "public" needs no filter and "connected"
 * matches nothing (profile.exists(true)).
 */
export function dataSourceFilters(
  source: "all" | "public" | "connected",
  connectedProfileIds: readonly string[],
): string[] {
  if (source === "all") return [];
  if (connectedProfileIds.length === 0) {
    return source === "public" ? [] : ["profile.exists(true)"];
  }
  return [
    source === "public"
      ? neqFilter("profile", connectedProfileIds)
      : eqFilter("profile", connectedProfileIds),
  ];
}
