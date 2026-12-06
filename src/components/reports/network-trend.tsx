"use client";

import { useState } from "react";

import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

import { TrendChart } from "./charts";

/** A network's daily trend, for the metric the user picks. */
export function NetworkTrend({
  label,
  trend,
  series,
}: {
  label: string;
  trend: { date: string; values: Record<string, number | null> }[];
  series: { key: string; label: string }[];
}) {
  const preferred =
    series.find((s) => s.key === "impressions") ??
    series.find((s) => s.key === "calc:Engagements") ??
    series[0]!;
  const [key, setKey] = useState(preferred.key);
  const current = series.find((s) => s.key === key) ?? preferred;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid w-fit gap-1.5">
        <Label htmlFor="trend-metric">Metric</Label>
        <NativeSelect
          id="trend-metric"
          value={current.key}
          onChange={(e) => setKey(e.target.value)}
        >
          {series.map((s) => (
            <NativeSelectOption key={s.key} value={s.key}>
              {s.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <TrendChart
        label={`${label} — ${current.label}`}
        data={trend.map((d) => ({
          date: d.date,
          [current.key]: d.values[current.key] ?? null,
        }))}
        series={[current]}
      />
    </div>
  );
}
