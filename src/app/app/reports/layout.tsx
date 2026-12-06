import { type ReactNode, Suspense } from "react";

import { PageHeader } from "@/components/app/page-header";
import { ReportNav } from "@/components/reports/report-nav";

/** Reports frame: the list of reports beside the open one. */
export default function ReportsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Reports"
        description="How your profiles and posts perform, with the formulas behind each figure."
      />
      <div className="grid gap-6 lg:grid-cols-[13rem_1fr]">
        <Suspense fallback={<div className="h-40" />}>
          <ReportNav />
        </Suspense>
        <div className="flex min-w-0 flex-col gap-6">{children}</div>
      </div>
    </div>
  );
}
