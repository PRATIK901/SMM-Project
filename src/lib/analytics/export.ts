/**
 * Report exports: each report becomes a title, notes and tables of text
 * (ReportExport), written out as CSV here and as PDF in the browser
 * (src/components/reports/export-buttons.tsx). Safe for client and server.
 */
import { formatInTimeZone } from "date-fns-tz";

import { formatMetricValue } from "@/lib/metrics/formulas";
import { NETWORK_LABELS } from "@/providers/networks";

import type {
  ComparedValue,
  MetricRow,
  NetworkReport,
  PostPerformanceReport,
  ProfilePerformanceReport,
  ReportExport,
  TagPerformanceReport,
} from "./reports";

export function formatChange(change: number | null): string {
  if (change === null || !Number.isFinite(change)) return "—";
  const pct = (change * 100).toFixed(1);
  return `${change > 0 ? "+" : ""}${pct}%`;
}

function periodNote(period: { start: string; end: string }, label = "Period") {
  return `${label}: ${period.start} to ${period.end}`;
}

function comparedTable(title: string, values: ComparedValue[]) {
  return {
    title,
    columns: ["Metric", "This period", "Previous period", "Change"],
    rows: values.map((v) => [
      v.label,
      formatMetricValue(v.value, v.format),
      formatMetricValue(v.previous, v.format),
      formatChange(v.change),
    ]),
  };
}

export function profilePerformanceExport(
  report: ProfilePerformanceReport,
  appName: string,
): ReportExport {
  return {
    title: `${appName} — Profile Performance`,
    notes: [
      periodNote(report.period),
      periodNote(report.previousPeriod, "Compared with"),
      `Profiles: ${report.profiles.map((p) => `${p.name} (${NETWORK_LABELS[p.network]})`).join(", ") || "none"}`,
      "Daily figures use each network's own time zone.",
    ],
    tables: [
      comparedTable("Summary", report.summary),
      {
        title: "Profiles",
        columns: [
          "Profile",
          "Network",
          "Followers",
          "Impressions",
          "Engagements",
          "Engagement rate (per impression)",
          "Net follower growth",
        ],
        rows: report.byProfile.map((p) => [
          p.name,
          NETWORK_LABELS[p.network],
          formatMetricValue(p.followers),
          formatMetricValue(p.impressions),
          formatMetricValue(p.engagements),
          formatMetricValue(p.engagementRate, "percent"),
          formatMetricValue(p.netFollowerGrowth),
        ]),
      },
      {
        title: "Daily trend",
        columns: ["Date", "Impressions", "Engagements", "Net follower growth"],
        rows: report.trend.map((d) => [
          d.date,
          formatMetricValue(d.impressions),
          formatMetricValue(d.engagements),
          formatMetricValue(d.netFollowerGrowth),
        ]),
      },
    ],
  };
}

function metricTable(title: string, rows: MetricRow[], compare: boolean) {
  return {
    title,
    columns: compare
      ? ["Metric", "This period", "Previous period", "Change", "Note"]
      : ["Metric", "Value", "Note"],
    rows: rows.map((r) => {
      const note = [
        r.premium ? "Premium" : "",
        r.formula ?? "",
        r.unavailable ?? "",
        r.note ?? "",
      ]
        .filter(Boolean)
        .join(" · ");
      return compare
        ? [
            r.label,
            formatMetricValue(r.value, r.format),
            formatMetricValue(r.previous, r.format),
            formatChange(r.change),
            note,
          ]
        : [r.label, formatMetricValue(r.value, r.format), note];
    }),
  };
}

export function networkExport(
  report: NetworkReport,
  appName: string,
): ReportExport {
  const network = NETWORK_LABELS[report.network];
  return {
    title: `${appName} — ${network} report`,
    notes: [
      periodNote(report.period),
      periodNote(report.previousPeriod, "Compared with"),
      report.timeZoneLabel,
      `Profiles: ${report.profiles.map((p) => p.name).join(", ") || "none"}`,
      ...(report.lockedMetrics.length > 0
        ? [
            `${report.lockedMetrics.length} premium metrics need a plan with premium analytics.`,
          ]
        : []),
    ],
    tables: [
      metricTable("Profile metrics", report.profileMetrics, true),
      metricTable(
        "Calculated profile metrics",
        report.calculatedProfileMetrics,
        true,
      ),
      ...report.demographics
        .filter((d) => d.buckets.length > 0)
        .map((d) => ({
          title: d.label,
          columns: ["Group", "Followers", "Share"],
          rows: d.buckets.map((b) => [
            b.label,
            formatMetricValue(b.value),
            formatMetricValue(d.total ? b.value / d.total : null, "percent"),
          ]),
        })),
      metricTable(
        `Post metrics (${report.posts.count} posts)`,
        report.posts.metrics,
        false,
      ),
      metricTable("Calculated post metrics", report.posts.calculated, false),
    ],
  };
}

export function postPerformanceExport(
  report: PostPerformanceReport,
  appName: string,
  timeZone: string,
): ReportExport {
  const columns = report.selected.map((key) =>
    report.columns.find((c) => c.key === key)!,
  );
  return {
    title: `${appName} — Post Performance`,
    notes: [
      `${periodNote(report.period)} (${timeZone})`,
      `${report.total} posts${report.truncated ? " (the first 10,000)" : ""}; page ${report.page} of ${report.totalPages}`,
    ],
    tables: [
      {
        title: "Posts",
        columns: [
          "Published",
          "Profile",
          "Post type",
          "Text",
          "Tags",
          "Link",
          ...columns.map((c) => c.label),
        ],
        rows: report.rows.map((r) => [
          formatInTimeZone(
            new Date(r.createdTime),
            timeZone,
            "yyyy-MM-dd HH:mm",
          ),
          r.profileName,
          r.postTypeLabel,
          r.text,
          r.tags.map((t) => t.text).join(", "),
          r.permaLink ?? "",
          ...columns.map((c) => formatMetricValue(r.values[c.key], c.format)),
        ]),
      },
    ],
  };
}

export function tagPerformanceExport(
  report: TagPerformanceReport,
  appName: string,
  timeZone: string,
): ReportExport {
  return {
    title: `${appName} — Tag Performance`,
    notes: [
      `${periodNote(report.period)} (${timeZone})`,
      "A post with several tags counts under each of them.",
    ],
    tables: [
      {
        title: "Tags",
        columns: [
          "Tag",
          "Posts",
          "Impressions",
          "Engagements",
          "Engagement rate (per impression)",
          "Video views",
        ],
        rows: report.rows.map((r) => [
          r.text,
          formatMetricValue(r.posts),
          formatMetricValue(r.impressions),
          formatMetricValue(r.engagements),
          formatMetricValue(r.engagementRate, "percent"),
          formatMetricValue(r.videoViews),
        ]),
      },
    ],
  };
}

/**
 * One CSV cell (RFC 4180 quoting). Text that a spreadsheet would run as a
 * formula (starting with = + - @ or a tab/CR) gets a leading apostrophe;
 * plain numbers like "-5" are left as they are.
 */
export function csvCell(value: string): string {
  const safe =
    /^[=+\-@\t\r]/.test(value) && !/^[-+]?[\d,.]+%?$/.test(value)
      ? `'${value}`
      : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The whole export as CSV: title and notes, then each table. */
export function toCsv(report: ReportExport): string {
  const lines: string[] = [csvCell(report.title)];
  for (const note of report.notes) lines.push(csvCell(note));
  for (const table of report.tables) {
    lines.push("", csvCell(table.title));
    lines.push(table.columns.map(csvCell).join(","));
    for (const row of table.rows) lines.push(row.map(csvCell).join(","));
  }
  return `${lines.join("\r\n")}\r\n`;
}

/** "profile-performance-2026-11-01-to-2026-11-28". */
export function exportFileName(
  title: string,
  period: { start: string; end: string },
) {
  const slug = title
    .split("—")
    .at(-1)!
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug}-${period.start}-to-${period.end}`;
}
