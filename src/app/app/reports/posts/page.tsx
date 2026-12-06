import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { NetworkBadge } from "@/components/publishing/network-badge";
import { ExportButtons } from "@/components/reports/export-buttons";
import { PostReportControls } from "@/components/reports/post-report-controls";
import {
  LockedMetricsNote,
  PremiumBadge,
} from "@/components/reports/premium-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { APP_NAME } from "@/config/brand";
import { postPerformanceExport } from "@/lib/analytics/export";
import {
  CONTENT_CATEGORY_LABELS,
  postReportParamsSchema,
  splitSort,
} from "@/lib/analytics/reports";
import { formatForUser } from "@/lib/dates";
import { formatMetricValue } from "@/lib/metrics/formulas";
import { postPerformanceReport } from "@/server/services/analytics/reports";

import { loadReportScope, type Params } from "../scope";

export const metadata: Metadata = { title: "Post Performance" };

function href(params: Params, changes: Params) {
  const next = new URLSearchParams({ ...params, ...changes });
  return `/app/reports/posts?${next.toString()}`;
}

async function Content({ searchParams }: PageProps<"/app/reports/posts">) {
  const loaded = await loadReportScope(await searchParams);
  const { ctx, params, profileOptions, scope, timeZone } = loaded;
  let error = loaded.error;
  const filters = postReportParamsSchema.safeParse(params);
  if (!filters.success) {
    error ??= filters.error.issues[0]?.message ?? "Invalid filters.";
  }
  const report =
    scope && filters.success
      ? await postPerformanceReport(
          ctx.workspace.id,
          scope,
          filters.data,
          timeZone,
        )
      : null;
  const columns = report
    ? report.selected.map((key) => report.columns.find((c) => c.key === key)!)
    : [];
  const [sortKey, sortDir] = splitSort(report?.sort ?? "created_time:desc");
  const sortHref = (key: string) =>
    href(params, {
      sort: `${key}:${sortKey === key && sortDir === "desc" ? "asc" : "desc"}`,
      page: "1",
    });
  const ariaSort = (key: string) =>
    sortKey === key
      ? sortDir === "asc"
        ? ("ascending" as const)
        : ("descending" as const)
      : undefined;
  const sortMark = (key: string) =>
    sortKey === key ? (sortDir === "asc" ? " ↑" : " ↓") : "";

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PostReportControls
          params={params}
          profileOptions={profileOptions}
          period={
            report?.period ?? {
              start: params.from ?? "",
              end: params.to ?? "",
            }
          }
          tags={report?.tags ?? []}
          postTypes={report?.postTypes ?? []}
          columns={report?.columns ?? []}
          selected={report?.selected ?? []}
        />
        {report ? (
          <ExportButtons
            report={postPerformanceExport(report, APP_NAME, timeZone)}
            period={report.period}
          />
        ) : null}
      </div>
      <FormAlert message={error} />
      {report ? (
        <>
          <p className="text-sm text-muted-foreground">
            Published posts from {report.period.start} to {report.period.end}{" "}
            (dates in {timeZone}). {report.total}{" "}
            {report.total === 1 ? "post" : "posts"}
            {report.truncated ? " (the first 10,000)" : ""}. Metrics are each
            post&apos;s latest lifetime figures.
          </p>
          <LockedMetricsNote count={report.lockedMetrics} />
          {report.rows.length === 0 ? (
            <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
              No published posts match.
            </p>
          ) : (
            <Table aria-label="Posts">
              <TableHeader>
                <TableRow>
                  <TableHead aria-sort={ariaSort("created_time")}>
                    <Link
                      href={sortHref("created_time")}
                      className="underline-offset-4 hover:underline"
                    >
                      Post{sortMark("created_time")}
                    </Link>
                  </TableHead>
                  {columns.map((c) => (
                    <TableHead
                      key={c.key}
                      aria-sort={ariaSort(c.key)}
                      className="text-right"
                    >
                      <span className="inline-flex items-center gap-1">
                        <Link
                          href={sortHref(c.key)}
                          className="underline-offset-4 hover:underline"
                        >
                          {c.label}
                          {sortMark(c.key)}
                        </Link>
                        {c.premium ? <PremiumBadge /> : null}
                      </span>
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="max-w-md align-top whitespace-normal">
                      <div className="flex flex-col gap-1">
                        <p className="line-clamp-2">{r.text || "(no text)"}</p>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                          <NetworkBadge network={r.network} />
                          <span>{r.profileName}</span>
                          <span>· {r.postTypeLabel}</span>
                          {r.contentCategory ? (
                            <span>
                              · {CONTENT_CATEGORY_LABELS[r.contentCategory]}
                            </span>
                          ) : null}
                          <span>
                            ·{" "}
                            <time dateTime={r.createdTime}>
                              {formatForUser(r.createdTime, timeZone, "PP p")}
                            </time>
                          </span>
                          {r.permaLink ? (
                            <a
                              href={r.permaLink}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="underline underline-offset-4"
                            >
                              View post
                            </a>
                          ) : null}
                        </div>
                        {r.tags.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {r.tags.map((t) => (
                              <Badge key={t.id} variant="outline">
                                {t.text}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </TableCell>
                    {columns.map((c) => (
                      <TableCell
                        key={c.key}
                        className="text-right align-top tabular-nums"
                      >
                        {formatMetricValue(r.values[c.key], c.format)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {report.totalPages > 1 ? (
            <nav aria-label="Pages" className="flex items-center gap-2">
              {report.page > 1 ? (
                <Link
                  href={href(params, { page: String(report.page - 1) })}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Previous page
                </Link>
              ) : null}
              <span className="text-sm text-muted-foreground">
                Page {report.page} of {report.totalPages}
              </span>
              {report.page < report.totalPages ? (
                <Link
                  href={href(params, { page: String(report.page + 1) })}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Next page
                </Link>
              ) : null}
            </nav>
          ) : null}
        </>
      ) : null}
    </>
  );
}

export default function PostPerformancePage(
  props: PageProps<"/app/reports/posts">,
) {
  return (
    <section aria-labelledby="report-title" className="flex flex-col gap-4">
      <h2 id="report-title" className="text-lg font-semibold">
        Post Performance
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
