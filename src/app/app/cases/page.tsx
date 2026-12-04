import { BriefcaseIcon } from "lucide-react";
import type { Metadata } from "next";

import { ComingSoon } from "@/components/app/coming-soon";

export const metadata: Metadata = { title: "Cases" };

export default function CasesPage() {
  return (
    <ComingSoon
      title="Cases"
      icon={BriefcaseIcon}
      description="Turn messages into cases, assign them and track them to resolution."
    />
  );
}
