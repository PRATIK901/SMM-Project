import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { MetricRow } from "@/lib/analytics/reports";
import { formatMetricValue } from "@/lib/metrics/formulas";

import { Change } from "./compared-cards";
import { PremiumBadge } from "./premium-badge";

/** Metrics with this and the previous period (or one value). */
export function MetricTable({
  label,
  rows,
  compare = true,
}: {
  label: string;
  rows: MetricRow[];
  compare?: boolean;
}) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        The reference doc lists none for this network.
      </p>
    );
  }
  return (
    <Table aria-label={label}>
      <TableHeader>
        <TableRow>
          <TableHead>Metric</TableHead>
          <TableHead className="text-right">
            {compare ? "This period" : "Total"}
          </TableHead>
          {compare ? (
            <>
              <TableHead className="text-right">Previous period</TableHead>
              <TableHead className="text-right">Change</TableHead>
            </>
          ) : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.key}>
            <TableCell className="whitespace-normal">
              <div className="flex flex-wrap items-center gap-2">
                <span>{r.label}</span>
                {r.premium ? <PremiumBadge /> : null}
              </div>
              {r.formula ? (
                <p className="text-xs text-muted-foreground">{r.formula}</p>
              ) : null}
              {r.unavailable ? (
                <p className="text-xs text-muted-foreground">{r.unavailable}</p>
              ) : null}
              {r.note ? (
                <p className="text-xs text-muted-foreground">{r.note}</p>
              ) : null}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {formatMetricValue(r.value, r.format)}
            </TableCell>
            {compare ? (
              <>
                <TableCell className="text-right tabular-nums">
                  {formatMetricValue(r.previous, r.format)}
                </TableCell>
                <TableCell className="text-right">
                  <Change change={r.change} />
                </TableCell>
              </>
            ) : null}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
