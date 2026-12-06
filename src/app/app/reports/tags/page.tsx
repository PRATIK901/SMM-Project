import type { Metadata } from "next";
import { Suspense } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { ExportButtons } from "@/components/reports/export-buttons";
import { ReportFilters } from "@/components/reports/report-filters";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { APP_NAME } from "@/config/brand";
import { tagPerformanceExport } from "@/lib/analytics/export";
import { formatMetricValue } from "@/lib/metrics/formulas";
import { tagPerformanceReport } from "@/server/services/analytics/reports";

import { loadReportScope } from "../scope";

export const metadata: Metadata = { title: "Tag Performance" };

async function Content({ searchParams }: PageProps<"/app/reports/tags">) {
  const { ctx, params, profileOptions, scope, error, timeZone } =
    await loadReportScope(await searchParams);
  const report = scope
    ? await tagPerformanceReport(ctx.workspace.id, scope, timeZone)
    : null;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <ReportFilters
          params={params}
          profileOptions={profileOptions}
          period={
            report?.period ?? {
              start: params.from ?? "",
              end: params.to ?? "",
            }
          }
        />
        {report ? (
          <ExportButtons
            report={tagPerformanceExport(report, APP_NAME, timeZone)}
            period={report.period}
          />
        ) : null}
      </div>
      <FormAlert message={error} />
      {report ? (
        <>
          <p className="text-sm text-muted-foreground">
            Published posts from {report.period.start} to {report.period.end}{" "}
            (dates in {timeZone}), grouped by tag. A post with several tags
            counts under each of them
            {report.truncated ? "; only the first 10,000 posts are read" : ""}.
          </p>
          {report.rows.length === 0 ? (
            <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
              No published posts in this period.
            </p>
          ) : (
            <Table aria-label="Tags">
              <TableHeader>
                <TableRow>
                  <TableHead>Tag</TableHead>
                  <TableHead className="text-right">Posts</TableHead>
                  <TableHead className="text-right">Impressions</TableHead>
                  <TableHead className="text-right">Engagements</TableHead>
                  <TableHead className="text-right">
                    Engagement rate (per impression)
                  </TableHead>
                  <TableHead className="text-right">Video views</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.rows.map((r) => (
                  <TableRow key={r.id ?? "none"}>
                    <TableCell>{r.text}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetricValue(r.posts)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetricValue(r.impressions)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetricValue(r.engagements)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetricValue(r.engagementRate, "percent")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetricValue(r.videoViews)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <p className="text-xs text-muted-foreground">
            Engagements use each network&apos;s Engagements formula; the rate
            counts only posts that report both engagements and impressions.
          </p>
        </>
      ) : null}
    </>
  );
}

export default function TagPerformancePage(
  props: PageProps<"/app/reports/tags">,
) {
  return (
    <section aria-labelledby="report-title" className="flex flex-col gap-4">
      <h2 id="report-title" className="text-lg font-semibold">
        Tag Performance
      </h2>
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading the report…</p>
        }
      >
        <Content {...props} />
      </Suspense>
    </section>
  );
}
