"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatMetricValue } from "@/lib/metrics/formulas";

/**
 * Charts for the Reports section. Colours are the brand's chart tokens
 * (--chart-1 … --chart-5 from src/config/brand.ts, each at least 4.5:1
 * against the background); lines also differ by dash pattern so they
 * don't rely on colour alone. Every chart has a text alternative: a
 * label and a table of the same numbers.
 */
const COLORS = [1, 2, 3, 4, 5].map((n) => `var(--chart-${n})`);
const DASHES = ["", "6 3", "2 3", "10 4 2 4", "1 4"];

export interface TrendSeries {
  key: string;
  label: string;
}

export function TrendChart({
  label,
  data,
  series,
}: {
  label: string;
  data: Record<string, string | number | null>[];
  series: TrendSeries[];
}) {
  const shown = series.slice(0, COLORS.length);
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-medium">{label}</figcaption>
      <div
        role="img"
        aria-label={`${label}: line chart by day of ${shown.map((s) => s.label).join(", ")}. The same numbers are in the table below.`}
        className="h-72 w-full"
      >
        <LineChart
          data={data}
          responsive
          style={{ width: "100%", height: "100%" }}
          margin={{ top: 8, right: 16, bottom: 8, left: 8 }}
        >
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis
            dataKey="date"
            stroke="var(--muted-foreground)"
            fontSize={12}
            tickMargin={8}
            minTickGap={24}
          />
          <YAxis
            stroke="var(--muted-foreground)"
            fontSize={12}
            width={56}
            tickFormatter={(v: number) => formatMetricValue(v)}
          />
          <Tooltip
            contentStyle={{
              background: "var(--popover)",
              color: "var(--popover-foreground)",
              border: "1px solid var(--border)",
              borderRadius: 8,
            }}
            formatter={(value) =>
              formatMetricValue(typeof value === "number" ? value : null)
            }
          />
          <Legend />
          {shown.map((s, i) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={COLORS[i]}
              strokeWidth={2}
              strokeDasharray={DASHES[i]}
              dot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">
          Show the numbers
        </summary>
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-xs">
            <caption className="sr-only">{label}</caption>
            <thead>
              <tr>
                <th scope="col" className="p-1 text-left">
                  Date
                </th>
                {shown.map((s) => (
                  <th key={s.key} scope="col" className="p-1 text-right">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={String(row.date)} className="border-t">
                  <th scope="row" className="p-1 text-left font-normal">
                    {row.date}
                  </th>
                  {shown.map((s) => (
                    <td key={s.key} className="p-1 text-right tabular-nums">
                      {formatMetricValue(
                        typeof row[s.key] === "number"
                          ? (row[s.key] as number)
                          : null,
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** A horizontal bar chart of a breakdown (largest groups first). */
export function BreakdownChart({
  label,
  buckets,
  total,
  max = 10,
  valueLabel = "Followers",
}: {
  label: string;
  buckets: { bucket: string; label: string; value: number }[];
  total: number;
  max?: number;
  /** What the values count (the bar's name and the table's column). */
  valueLabel?: string;
}) {
  const top = buckets.slice(0, max);
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-sm font-medium">{label}</figcaption>
      {top.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No data for this period.
        </p>
      ) : (
        <>
          <div
            role="img"
            aria-label={`${label}: bar chart of the ${top.length} largest groups. The same numbers are in the table below.`}
            style={{ height: Math.max(120, top.length * 28 + 32) }}
            className="w-full"
          >
            <BarChart
              data={top}
              layout="vertical"
              responsive
              style={{ width: "100%", height: "100%" }}
              margin={{ top: 4, right: 16, bottom: 4, left: 8 }}
            >
              <CartesianGrid
                stroke="var(--border)"
                strokeDasharray="3 3"
                horizontal={false}
              />
              <XAxis
                type="number"
                stroke="var(--muted-foreground)"
                fontSize={12}
                tickFormatter={(v: number) => formatMetricValue(v)}
              />
              <YAxis
                type="category"
                dataKey="label"
                stroke="var(--muted-foreground)"
                fontSize={12}
                width={130}
              />
              <Tooltip
                contentStyle={{
                  background: "var(--popover)",
                  color: "var(--popover-foreground)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                }}
                formatter={(value) =>
                  formatMetricValue(typeof value === "number" ? value : null)
                }
              />
              <Bar
                dataKey="value"
                name={valueLabel}
                fill={COLORS[0]}
                isAnimationActive={false}
              />
            </BarChart>
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">
              Show the numbers
            </summary>
            <table className="w-full text-xs">
              <caption className="sr-only">{label}</caption>
              <thead>
                <tr>
                  <th scope="col" className="p-1 text-left">
                    Group
                  </th>
                  <th scope="col" className="p-1 text-right">
                    {valueLabel}
                  </th>
                  <th scope="col" className="p-1 text-right">
                    Share
                  </th>
                </tr>
              </thead>
              <tbody>
                {buckets.map((b) => (
                  <tr key={b.bucket} className="border-t">
                    <th scope="row" className="p-1 text-left font-normal">
                      {b.label}
                    </th>
                    <td className="p-1 text-right tabular-nums">
                      {formatMetricValue(b.value)}
                    </td>
                    <td className="p-1 text-right tabular-nums">
                      {formatMetricValue(
                        total ? b.value / total : null,
                        "percent",
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </figure>
  );
}
