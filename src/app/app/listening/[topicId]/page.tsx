import type { Metadata } from "next";

import type { ListeningNetwork } from "@/generated/prisma/enums";
import { Suspense } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import { ListeningFilters } from "@/components/listening/listening-filters";
import { UrlSelect } from "@/components/listening/url-select";
import { BreakdownChart, TrendChart } from "@/components/reports/charts";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  dimensionKey,
  LISTENING_DIMENSION_LABELS,
  LISTENING_DIMENSIONS,
  LISTENING_NETWORK_LABELS,
  TOPIC_METRICS,
} from "@/lib/listening/fields";
import { formatMetricValue } from "@/lib/metrics/formulas";
import {
  ListeningRequestError,
  readBreakdown,
  topicDashboard,
} from "@/server/services/listening/view";

import { loadTopicScope } from "./scope";

export const metadata: Metadata = { title: "Topic metrics" };

const CARDS = [
  ["messages_count", "Volume"],
  ["engagements", "Engagements"],
  ["impressions", "Potential impressions"],
  ["authors_count", "Authors"],
  ["from.followers_count", "Author followers"],
] as const;

function networkLabel(value: string) {
  return LISTENING_NETWORK_LABELS[value as ListeningNetwork] ?? value;
}

function bucketLabel(dimension: string, value: unknown) {
  if (value === null || value === undefined) return "Not known";
  if (dimension === "network") return networkLabel(String(value));
  if (dimension === "created_time.by(day)") return String(value).slice(0, 10);
  if (dimension === "created_time.by(month)") return String(value).slice(0, 7);
  if (dimension === "explicit_label")
    return value ? "Explicit" : "Not explicit";
  return String(value);
}

async function Content({
  params,
  searchParams,
}: PageProps<"/app/listening/[topicId]">) {
  const { topicId } = await params;
  const scope = await loadTopicScope(topicId, await searchParams);
  const breakdown = readBreakdown(scope.params.dim);
  let error = scope.error;
  let data: Awaited<ReturnType<typeof topicDashboard>> | null = null;
  try {
    data = await topicDashboard(
      scope.ctx.workspace.id,
      topicId,
      scope.view,
      scope.timeZone,
      breakdown,
    );
  } catch (e) {
    if (!(e instanceof ListeningRequestError)) throw e;
    error = e.message;
  }
  const by = data?.trendBy === "created_time.by(month)" ? "month" : "day";
  return (
    <>
      <ListeningFilters
        idPrefix="listening-metrics-filters"
        key={JSON.stringify(scope.params)}
        params={scope.params}
        view={scope.view}
        networks={scope.networks}
        timeZone={scope.timeZone}
      />
      <FormAlert message={error} />
      {data ? (
        <>
          <ul
            aria-label="Totals"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          >
            {CARDS.map(([key, label]) => (
              <li key={key} className="rounded-lg border p-4">
                <p className="text-sm text-muted-foreground">{label}</p>
                <p className="text-2xl font-semibold tabular-nums">
                  {formatMetricValue(data.totals[key] ?? null)}
                </p>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Sentiment:{" "}
            {formatMetricValue(data.totals.positive_sentiments_count ?? 0)}{" "}
            positive ·{" "}
            {formatMetricValue(data.totals.neutral_sentiments_count ?? 0)}{" "}
            neutral ·{" "}
            {formatMetricValue(data.totals.negative_sentiments_count ?? 0)}{" "}
            negative. Author followers counts each author once, at their latest
            follower count.
          </p>

          <div className="grid gap-6 xl:grid-cols-2">
            <TrendChart
              label={`Volume by ${by}`}
              data={data.trend}
              series={[{ key: "messages_count", label: "Messages" }]}
            />
            <TrendChart
              label={`Sentiment by ${by}`}
              data={data.trend}
              series={[
                { key: "positive", label: "Positive" },
                { key: "neutral", label: "Neutral" },
                { key: "negative", label: "Negative" },
                { key: "unclassified", label: "Unclassified" },
              ]}
            />
            <BreakdownChart
              label="Share by network"
              valueLabel="Messages"
              buckets={data.network.map((b) => ({
                ...b,
                label: networkLabel(b.bucket),
              }))}
              total={data.total}
            />
            <BreakdownChart
              label="Top keywords"
              valueLabel="Messages"
              buckets={data.keywords}
              total={data.total}
              max={15}
            />
            <BreakdownChart
              label="Top countries"
              valueLabel="Messages"
              buckets={data.countries}
              total={data.total}
            />
            <BreakdownChart
              label="Top cities"
              valueLabel="Messages"
              buckets={data.cities}
              total={data.total}
            />
          </div>

          <section
            aria-labelledby="breakdown-title"
            className="flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="breakdown-title" className="text-lg font-semibold">
                Metrics by {LISTENING_DIMENSION_LABELS[breakdown].toLowerCase()}
              </h2>
              <UrlSelect
                id="listening-dimension"
                label="Break down by"
                name="dim"
                value={breakdown}
                params={scope.params}
                options={LISTENING_DIMENSIONS.map((d) => ({
                  value: d,
                  label: LISTENING_DIMENSION_LABELS[d],
                }))}
              />
            </div>
            <div className="overflow-x-auto">
              <Table aria-labelledby="breakdown-title">
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      {LISTENING_DIMENSION_LABELS[breakdown]}
                    </TableHead>
                    {TOPIC_METRICS.map((m) => (
                      <TableHead key={m.key} className="text-right">
                        {m.label}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.breakdown.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={TOPIC_METRICS.length + 1}>
                        No messages match these filters.
                      </TableCell>
                    </TableRow>
                  ) : (
                    data.breakdown.map((row, i) => (
                      <TableRow key={i}>
                        <TableCell>
                          {bucketLabel(
                            breakdown,
                            row.dimensions[dimensionKey(breakdown)],
                          )}
                        </TableCell>
                        {TOPIC_METRICS.map((m) => (
                          <TableCell
                            key={m.key}
                            className="text-right tabular-nums"
                          >
                            {formatMetricValue(row.metrics[m.key] ?? null)}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
            <p className="text-xs text-muted-foreground">
              A message with several media types counts under each.
              &ldquo;—&rdquo; means no message in the group reports that metric.
            </p>
          </section>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Filters sent</summary>
            <pre className="mt-1 overflow-x-auto font-mono whitespace-pre-wrap">
              {data.filters.join("\n")}
            </pre>
          </details>
        </>
      ) : null}
    </>
  );
}

export default function TopicMetricsPage(
  props: PageProps<"/app/listening/[topicId]">,
) {
  return (
    <section aria-label="Metrics" className="flex flex-col gap-4">
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading metrics…</p>
        }
      >
        <Content {...props} />
      </Suspense>
    </section>
  );
}
