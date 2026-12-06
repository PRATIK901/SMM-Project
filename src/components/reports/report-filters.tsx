"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { FilterMenu, type FilterOption } from "@/components/inbox/filter-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Profiles and dates for a report, kept in the URL (profiles, from, to)
 * so the other reports and exports use the same choice.
 */
export function ReportFilters({
  params,
  profileOptions,
  period,
  children,
}: {
  params: Record<string, string>;
  profileOptions: FilterOption[];
  period: { start: string; end: string };
  children?: (apply: ApplyFilters) => React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState(period.start);
  const [to, setTo] = useState(period.end);

  const apply: ApplyFilters = (changes) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      const text = Array.isArray(value) ? value.join(",") : value;
      if (text) next.set(key, text);
      else next.delete(key);
    }
    startTransition(() => {
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    });
  };

  const profiles = params.profiles
    ? params.profiles.split(",").filter(Boolean)
    : [];

  return (
    <form
      aria-label="Report filters"
      aria-busy={pending}
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        apply({ from, to });
      }}
    >
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">Profiles</span>
        <FilterMenu
          label={profiles.length === 0 ? "All profiles" : "Profiles"}
          options={profileOptions}
          selected={profiles}
          onChange={(values) => apply({ profiles: values })}
          emptyText="Connect profiles in Settings → Profiles."
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="report-from">From</Label>
        <Input
          id="report-from"
          type="date"
          value={from}
          max={to}
          onChange={(e) => setFrom(e.target.value)}
          className="w-40"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="report-to">To</Label>
        <Input
          id="report-to"
          type="date"
          value={to}
          min={from}
          onChange={(e) => setTo(e.target.value)}
          className="w-40"
        />
      </div>
      <Button type="submit" size="sm" disabled={pending}>
        Apply dates
      </Button>
      {children?.(apply)}
    </form>
  );
}

export type ApplyFilters = (
  changes: Record<string, string | string[] | null>,
) => void;
