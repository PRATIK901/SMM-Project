import type { Metadata } from "next";
import { Suspense } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { NetworkBadge } from "@/components/publishing/network-badge";
import { TrendChart } from "@/components/reports/charts";
import { ComparedCards } from "@/components/reports/compared-cards";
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
import { profilePerformanceExport } from "@/lib/analytics/export";
import { formatMetricValue } from "@/lib/metrics/formulas";
import { profilePerformanceReport } from "@/server/services/analytics/reports";

import { loadReportScope } from "./scope";

export const metadata: Metadata = { title: "Profile Performance" };

async function Content({ searchParams }: PageProps<"/app/reports">) {
  const { ctx, params, profileOptions, scope, error } = await loadReportScope(
    await searchParams,
  );
  const report = scope
    ? await profilePerformanceReport(ctx.workspace.id, scope)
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
            report={profilePerformanceExport(report, APP_NAME)}
            period={report.period}
          />
        ) : null}
      </div>
      <FormAlert message={error} />
      {report ? (
        report.profiles.length === 0 ? (
          <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
            No profiles yet. Connect one in Settings → Profiles.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {report.period.start} to {report.period.end}, compared with{" "}
              {report.previousPeriod.start} to {report.previousPeriod.end}.
              Daily figures are dated in each network&apos;s own time zone.
            </p>
            <ComparedCards values={report.summary} />
            <TrendChart
              label="Daily trend"
              data={report.trend}
              series={[
                { key: "impressions", label: "Impressions" },
                { key: "engagements", label: "Engagements" },
                { key: "netFollowerGrowth", label: "Net follower growth" },
              ]}
            />
            <Table aria-label="Profiles">
              <TableHeader>
                <TableRow>
                  <TableHead>Profile</TableHead>
                  <TableHead className="text-right">Followers</TableHead>
                  <TableHead className="text-right">Impressions</TableHead>
                  <TableHead className="text-right">Engagements</TableHead>
                  <TableHead className="text-right">
                    Engagement rate (per impression)
                  </TableHead>
                  <TableHead className="text-right">
                    Net follower growth
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.byProfile.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        <NetworkBadge network={p.network} />
                        {p.name}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetricValue(p.followers)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetricValue(p.impressions)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetricValue(p.engagements)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetricValue(p.engagementRate, "percent")}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMetricValue(p.netFollowerGrowth)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="text-xs text-muted-foreground">
              “—” means the figure can&apos;t be worked out: the network
              doesn&apos;t report a metric the formula needs, there&apos;s no
              data yet, or it would divide by zero.
            </p>
          </>
        )
      ) : null}
    </>
  );
}

export default function ProfilePerformancePage(
  props: PageProps<"/app/reports">,
) {
  return (
    <section aria-labelledby="report-title" className="flex flex-col gap-4">
      <h2 id="report-title" className="text-lg font-semibold">
        Profile Performance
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
