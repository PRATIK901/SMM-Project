import { BarChart3Icon } from "lucide-react";
import type { Metadata } from "next";

import { ComingSoon } from "@/components/app/coming-soon";

export const metadata: Metadata = { title: "Reports" };

export default function ReportsPage() {
  return (
    <ComingSoon
      title="Reports"
      icon={BarChart3Icon}
      description="See how your profiles and posts perform over time."
    />
  );
}
