import { SendIcon } from "lucide-react";
import type { Metadata } from "next";

import { ComingSoon } from "@/components/app/coming-soon";

export const metadata: Metadata = { title: "Publishing" };

export default function PublishingPage() {
  return (
    <ComingSoon
      title="Publishing"
      icon={SendIcon}
      description="Plan, schedule and publish posts to your social profiles."
    />
  );
}
