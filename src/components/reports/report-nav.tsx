"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { REPORT_NETWORKS } from "@/lib/analytics/networks";
import { cn } from "@/lib/utils";
import { NETWORK_LABELS } from "@/providers/networks";

const REPORTS = [
  { href: "/app/reports", label: "Profile Performance" },
  { href: "/app/reports/posts", label: "Post Performance" },
  { href: "/app/reports/tags", label: "Tag Performance" },
];

/** The reports, keeping the chosen profiles and dates. */
export function ReportNav() {
  const pathname = usePathname();
  const search = useSearchParams();
  const keep = new URLSearchParams();
  for (const key of ["profiles", "from", "to"]) {
    const value = search.get(key);
    if (value) keep.set(key, value);
  }
  const query = keep.toString();
  const link = (href: string) => (query ? `${href}?${query}` : href);
  const item = (href: string, label: string) => {
    const current = pathname === href;
    return (
      <Link
        key={href}
        href={link(href)}
        aria-current={current ? "page" : undefined}
        className={cn(
          "rounded-md px-2 py-1.5 text-sm hover:bg-muted",
          current && "bg-muted font-medium",
        )}
      >
        {label}
      </Link>
    );
  };
  return (
    <nav aria-label="Reports" className="flex flex-col gap-1">
      {REPORTS.map((r) => item(r.href, r.label))}
      <p className="mt-3 px-2 text-xs text-muted-foreground">Networks</p>
      {REPORT_NETWORKS.map((n) =>
        item(`/app/reports/networks/${n.slug}`, NETWORK_LABELS[n.network]),
      )}
    </nav>
  );
}
