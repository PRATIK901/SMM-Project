"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";

/** Metrics / Messages tabs of a topic, keeping the filters in the URL. */
export function TopicTabs({ topicId }: { topicId: string }) {
  const pathname = usePathname();
  const search = new URLSearchParams(useSearchParams());
  search.delete("page");
  search.delete("sort");
  search.delete("limit");
  search.delete("dim");
  const query = search.toString();
  const tabs = [
    { href: `/app/listening/${topicId}`, label: "Metrics" },
    { href: `/app/listening/${topicId}/messages`, label: "Messages" },
  ];
  return (
    <nav aria-label="Topic views" className="flex gap-1 border-b">
      {tabs.map((tab) => {
        const current = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={query ? `${tab.href}?${query}` : tab.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm",
              current
                ? "border-primary font-medium"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
