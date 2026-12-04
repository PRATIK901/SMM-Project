import { ImageIcon } from "lucide-react";
import type { Metadata } from "next";

import { ComingSoon } from "@/components/app/coming-soon";

export const metadata: Metadata = { title: "Media" };

export default function MediaPage() {
  return (
    <ComingSoon
      title="Media"
      icon={ImageIcon}
      description="Keep the images and videos you use in posts in one library."
    />
  );
}
