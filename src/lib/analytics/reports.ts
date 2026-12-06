/**
 * Reports: URL parameters and the data each report page renders and
 * exports. Safe for client and server.
 */
import { z } from "zod";

import type {
  ContentCategory,
  Network,
  PostType,
} from "@/generated/prisma/enums";
import type { ResolvedFormula } from "@/lib/metrics/formulas";

import { MAX_PROFILES_PER_REQUEST } from "./request";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

const csv = <T extends z.ZodType<unknown, string>>(item: T) =>
  z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").filter(Boolean) : []))
    .pipe(z.array(item));

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function dayCount(start: string, end: string): number {
  return Math.round((Date.parse(end) - Date.parse(start)) / DAY_MS) + 1;
}

/** The default period: the 28 days up to yesterday (UTC). */
export function defaultPeriod(now: Date) {
  const end = addDays(now.toISOString().slice(0, 10), -1);
  return { from: addDays(end, -27), to: end };
}

export const reportParamsSchema = z
  .object({
    profiles: csv(z.uuid()).pipe(
      z
        .array(z.uuid())
        .max(
          MAX_PROFILES_PER_REQUEST,
          `Choose at most ${MAX_PROFILES_PER_REQUEST} profiles.`,
        ),
    ),
    from: z.string().regex(DATE, "Pick a start date.").optional(),
    to: z.string().regex(DATE, "Pick an end date.").optional(),
  })
  .superRefine((v, ctx) => {
    if (v.from && v.to) {
      if (v.to < v.from) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: "The end date is before the start date.",
        });
      } else {
        // The doc: a reporting period of at most 1 year (end included).
        const yearLater = new Date(`${v.from}T00:00:00Z`);
        yearLater.setUTCFullYear(yearLater.getUTCFullYear() + 1);
        if (Date.parse(`${v.to}T00:00:00Z`) >= yearLater.getTime()) {
          ctx.addIssue({
            code: "custom",
            path: ["to"],
            message: "Pick a period of at most 1 year.",
          });
        }
      }
    }
  });

export const POST_SORT_DEFAULT = "created_time:desc";

export const postReportParamsSchema = z.object({
  tags: csv(z.uuid()),
  postTypes: csv(z.string().regex(/^[A-Z_]+$/)),
  categories: csv(z.string().regex(/^[A-Z_]+$/)),
  /** Metric keys and "calc:<name>" of calculated metrics. */
  columns: csv(z.string().max(120)),
  sort: z
    .string()
    .regex(/^.+:(asc|desc)$/)
    .optional(),
  page: z.coerce.number().int().min(1).optional(),
});

/** "calc:Engagements:desc" → ["calc:Engagements", "desc"]. */
export function splitSort(sort: string): [string, "asc" | "desc"] {
  const i = sort.lastIndexOf(":");
  return [sort.slice(0, i), sort.slice(i + 1) === "asc" ? "asc" : "desc"];
}

export interface Period {
  start: string;
  end: string;
}

export type ValueFormat = ResolvedFormula["format"];

export interface ReportProfile {
  id: string;
  name: string;
  network: Network;
}

/** A figure for the period, with the previous period's for comparison. */
export interface ComparedValue {
  key: string;
  label: string;
  value: number | null;
  previous: number | null;
  /** Fraction (0.1 = +10%); null when it can't be computed. */
  change: number | null;
  format: ValueFormat;
  /** How it's worked out, shown under the label. */
  note?: string;
}

export interface ProfilePerformanceReport {
  period: Period;
  previousPeriod: Period;
  profiles: ReportProfile[];
  summary: ComparedValue[];
  trend: {
    date: string;
    impressions: number | null;
    engagements: number | null;
    netFollowerGrowth: number | null;
  }[];
  byProfile: {
    id: string;
    name: string;
    network: Network;
    followers: number | null;
    impressions: number | null;
    engagements: number | null;
    engagementRate: number | null;
    netFollowerGrowth: number | null;
  }[];
}

export interface MetricRow extends ComparedValue {
  premium: boolean;
  /** The doc's formula, for calculated metrics. */
  formula?: string;
  /** Why it can't be shown on this network. */
  unavailable?: string | null;
}

export interface DemographicBreakdown {
  key: string;
  label: string;
  /** Biggest first. */
  buckets: { bucket: string; label: string; value: number }[];
  total: number;
}

export interface NetworkReport {
  network: Network;
  period: Period;
  previousPeriod: Period;
  profiles: ReportProfile[];
  timeZoneLabel: string;
  premium: boolean;
  profileMetrics: MetricRow[];
  calculatedProfileMetrics: MetricRow[];
  /** Premium metrics hidden on this plan (labels only). */
  lockedMetrics: string[];
  /** Daily totals: date → metric key / calculated name → value. */
  trend: { date: string; values: Record<string, number | null> }[];
  /** The series a chart can show (sum metrics and calculated counts). */
  trendSeries: { key: string; label: string }[];
  demographics: DemographicBreakdown[];
  posts: {
    count: number;
    metrics: MetricRow[];
    calculated: MetricRow[];
  };
}

export interface PostColumn {
  /** A metric key, or "calc:<name>". */
  key: string;
  label: string;
  format: ValueFormat;
  premium: boolean;
  /** Networks that have it. */
  networks: Network[];
}

export interface PostRow {
  id: string;
  guid: string;
  profileName: string;
  network: Network;
  postType: PostType;
  postTypeLabel: string;
  contentCategory: ContentCategory | null;
  createdTime: string;
  text: string;
  permaLink: string | null;
  tags: { id: string; text: string }[];
  values: Record<string, number | null>;
}

export interface PostPerformanceReport {
  period: Period;
  profiles: ReportProfile[];
  columns: PostColumn[];
  selected: string[];
  sort: string;
  rows: PostRow[];
  total: number;
  /** True when more posts matched than the 10,000 a report reads. */
  truncated: boolean;
  page: number;
  totalPages: number;
  premium: boolean;
  lockedMetrics: number;
  postTypes: { value: PostType; label: string }[];
  tags: { id: string; text: string }[];
}

export interface TagPerformanceRow {
  id: string | null;
  text: string;
  posts: number;
  impressions: number | null;
  engagements: number | null;
  engagementRate: number | null;
  videoViews: number | null;
}

export interface TagPerformanceReport {
  period: Period;
  profiles: ReportProfile[];
  rows: TagPerformanceRow[];
  truncated: boolean;
}

/** What "Export CSV / PDF" writes: a title, notes and tables of text. */
export interface ReportExport {
  title: string;
  notes: string[];
  tables: { title: string; columns: string[]; rows: string[][] }[];
}

/** The doc's content_category values, as the UI names them. */
export const CONTENT_CATEGORY_LABELS: Record<ContentCategory, string> = {
  ALBUM: "Album",
  VIDEO: "Video",
  PHOTO: "Photo",
  LINK: "Link",
  POLL: "Poll",
  TEXT: "Text",
};
