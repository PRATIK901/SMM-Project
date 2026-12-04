import { EarIcon } from "lucide-react";
import type { Metadata } from "next";

import { ComingSoon } from "@/components/app/coming-soon";

export const metadata: Metadata = { title: "Listening" };

export default function ListeningPage() {
  return (
    <ComingSoon
      title="Listening"
      icon={EarIcon}
      description="Follow topics and themes across social networks."
    />
  );
}
