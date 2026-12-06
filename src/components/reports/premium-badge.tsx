import { Badge } from "@/components/ui/badge";

/** Marks a metric the doc lists as "Premium Analytics Required". */
export function PremiumBadge() {
  return (
    <Badge variant="secondary" title="Premium Analytics Required">
      Premium
    </Badge>
  );
}

/** Says how many premium metrics this plan hides. */
export function LockedMetricsNote({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
      <PremiumBadge />
      {count} more {count === 1 ? "metric needs" : "metrics need"} a plan with
      premium analytics (Pro or Agency).
    </p>
  );
}
