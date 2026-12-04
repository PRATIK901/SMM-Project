import { InboxIcon } from "lucide-react";
import type { Metadata } from "next";

import { ComingSoon } from "@/components/app/coming-soon";

export const metadata: Metadata = { title: "Inbox" };

export default function InboxPage() {
  return (
    <ComingSoon
      title="Inbox"
      icon={InboxIcon}
      description="Read and reply to messages from all your social profiles in one place."
    />
  );
}
