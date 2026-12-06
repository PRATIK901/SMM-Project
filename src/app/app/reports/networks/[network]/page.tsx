import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { BreakdownChart } from "@/components/reports/charts";
import { ExportButtons } from "@/components/reports/export-buttons";
import { MetricTable } from "@/components/reports/metric-table";
import { LockedMetricsNote } from "@/components/reports/premium-badge";
import { ReportFilters } from "@/components/reports/report-filters";
import { NetworkTrend } from "@/components/reports/network-trend";
import { APP_NAME } from "@/config/brand";
import { networkExport } from "@/lib/analytics/export";
import { networkForSlug, REPORT_NETWORKS } from "@/lib/analytics/networks";
import { NETWORK_LABELS } from "@/providers/networks";
import { networkReport } from "@/server/services/analytics/reports";

import { loadReportScope } from "../../scope";

export async function generateMetadata({
  params,
}: PageProps<"/app/reports/networks/[network]">): Promise<Metadata> {
  const network = networkForSlug((await params).network);
  return { title: network ? `${NETWORK_LABELS[network]} report` : "Report" };
}

export function generateStaticParams() {
  return REPORT_NETWORKS.map((n) => ({ network: n.slug }));
}

async function Content({
  params,
  searchParams,
}: PageProps<"/app/reports/networks/[network]">) {
  const network = networkForSlug((await params).network);
  if (!network) notFound();
  const loaded = await loadReportScope(await searchParams);
  const { ctx, profileOptions, scope, error } = loaded;
  const report = scope
    ? await networkReport(ctx.workspace.id, scope, network)
    : null;
  const label = NETWORK_LABELS[network];
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <ReportFilters
          params={loaded.params}
          profileOptions={profileOptions}
          period={
            report?.period ?? {
              start: loaded.params.from ?? "",
              end: loaded.params.to ?? "",
            }
          }
        />
        {report ? (
          <ExportButtons
            report={networkExport(report, APP_NAME)}
            period={report.period}
          />
        ) : null}
      </div>
      <FormAlert message={error} />
      {report ? (
        report.profiles.length === 0 ? (
          <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
            No {label} profiles in this report. Connect one in Settings →
            Profiles, or add {label} profiles to the profile filter.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">
              {report.period.start} to {report.period.end}, compared with{" "}
              {report.previousPeriod.start} to {report.previousPeriod.end}.{" "}
              <strong className="font-medium text-foreground">
                {report.timeZoneLabel}.
              </strong>{" "}
              Profiles: {report.profiles.map((p) => p.name).join(", ")}.
            </p>
            <LockedMetricsNote count={report.lockedMetrics.length} />
            {report.trendSeries.length > 0 ? (
              <NetworkTrend
                label={`${label}: daily trend`}
                trend={report.trend}
                series={report.trendSeries}
              />
            ) : null}
            <section
              aria-labelledby="profile-metrics"
              className="flex flex-col gap-2"
            >
              <h3 id="profile-metrics" className="font-medium">
                Profile metrics
              </h3>
              <MetricTable
                label="Profile metrics"
                rows={report.profileMetrics}
              />
            </section>
            <section
              aria-labelledby="calculated-metrics"
              className="flex flex-col gap-2"
            >
              <h3 id="calculated-metrics" className="font-medium">
                Calculated profile metrics
              </h3>
              <MetricTable
                label="Calculated profile metrics"
                rows={report.calculatedProfileMetrics}
              />
            </section>
            {report.demographics.length > 0 ? (
              <section
                aria-labelledby="demographics"
                className="flex flex-col gap-3"
              >
                <h3 id="demographics" className="font-medium">
                  Demographics
                </h3>
                <p className="text-xs text-muted-foreground">
                  The latest breakdown in the period, added up across profiles.
                </p>
                <div className="grid gap-6 xl:grid-cols-2">
                  {report.demographics.map((d) => (
                    <BreakdownChart
                      key={d.key}
                      label={d.label}
                      buckets={d.buckets}
                      total={d.total}
                    />
                  ))}
                </div>
              </section>
            ) : null}
            <section
              aria-labelledby="post-metrics"
              className="flex flex-col gap-2"
            >
              <h3 id="post-metrics" className="font-medium">
                Posts published in the period ({report.posts.count})
              </h3>
              <MetricTable
                label="Post metrics"
                rows={report.posts.metrics}
                compare={false}
              />
              <MetricTable
                label="Calculated post metrics"
                rows={report.posts.calculated}
                compare={false}
              />
            </section>
          </>
        )
      ) : null}
    </>
  );
}

export default function NetworkReportPage(
  props: PageProps<"/app/reports/networks/[network]">,
) {
  return (
    <section aria-labelledby="report-title" className="flex flex-col gap-4">
      <Suspense fallback={null}>
        <Title params={props.params} />
      </Suspense>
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

async function Title({
  params,
}: {
  params: PageProps<"/app/reports/networks/[network]">["params"];
}) {
  const network = networkForSlug((await params).network);
  return (
    <h2 id="report-title" className="text-lg font-semibold">
      {network ? NETWORK_LABELS[network] : "Network"}
    </h2>
  );
}
