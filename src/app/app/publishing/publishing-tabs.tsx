import Link from "next/link";

import { cn } from "@/lib/utils";

const TABS = [
  { key: "calendar", label: "Calendar", href: "/app/publishing" },
  { key: "sent", label: "Sent posts", href: "/app/publishing/sent" },
] as const;

/** Calendar / Sent posts switcher (links, so each view has its own URL). */
export function PublishingTabs({ current }: { current: "calendar" | "sent" }) {
  return (
    <nav aria-label="Publishing views" className="flex gap-1 border-b">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === current ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 px-3 py-2 text-sm",
            tab.key === current
              ? "border-primary font-medium"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
