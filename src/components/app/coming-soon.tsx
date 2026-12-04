import type { LucideIcon } from "lucide-react";

import { PageHeader } from "./page-header";

/** Placeholder for an area of the app that is not built yet. */
export function ComingSoon({
  title,
  description,
  icon: Icon,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} />
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-center">
        <Icon aria-hidden="true" className="size-8 text-muted-foreground" />
        <p className="font-medium">Coming soon</p>
        <p className="max-w-md text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}
