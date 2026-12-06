import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";

import type { ComparedValue } from "@/lib/analytics/reports";
import { formatChange } from "@/lib/analytics/export";
import { formatMetricValue } from "@/lib/metrics/formulas";

/** Summary figures with the change from the previous period. */
export function ComparedCards({
  values,
  label = "Summary",
}: {
  values: ComparedValue[];
  label?: string;
}) {
  return (
    <section aria-label={label}>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {values.map((v) => (
          <div
            key={v.key}
            className="flex flex-col gap-1 rounded-lg border p-4"
          >
            <dt className="text-sm text-muted-foreground">{v.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">
              {formatMetricValue(v.value, v.format)}
            </dd>
            <dd className="flex items-center gap-1 text-xs text-muted-foreground">
              <Change change={v.change} />
              <span>
                previous period: {formatMetricValue(v.previous, v.format)}
              </span>
            </dd>
            {v.note ? (
              <dd className="text-xs text-muted-foreground">{v.note}</dd>
            ) : null}
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Change({ change }: { change: number | null }) {
  if (change === null) return <span aria-label="No change figure">—</span>;
  const Icon = change >= 0 ? ArrowUpIcon : ArrowDownIcon;
  return (
    <span className="inline-flex items-center gap-0.5 font-medium text-foreground">
      <Icon aria-hidden="true" className="size-3" />
      {formatChange(change)}
    </span>
  );
}
