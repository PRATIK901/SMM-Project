"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

import { FilterMenu } from "@/components/inbox/filter-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { CASE_SORTS } from "@/lib/cases/filters";
import {
  BY_RULE,
  CASE_PRIORITY_LABELS,
  CASE_STATUS_LABELS,
  CASE_STATUSES,
  CASE_TYPE_LABELS,
} from "@/lib/cases/labels";
import type { CaseOptions } from "@/lib/cases/types";
import { formatForUser, userInputToUtc } from "@/lib/dates";
import { CASE_PRIORITIES, CASE_TYPES } from "@/lib/inbox/schemas";

const SORT_LABELS: Record<(typeof CASE_SORTS)[number], string> = {
  "created_time:desc": "Newest first",
  "created_time:asc": "Oldest first",
  "updated_time:desc": "Recently updated",
  "updated_time:asc": "Least recently updated",
};

/** The doc's three case date filters: [label, from param, before param]. */
const RANGES = [
  ["Created", "createdFrom", "createdBefore"],
  ["Updated", "updatedFrom", "updatedBefore"],
  ["Latest activity", "activityFrom", "activityBefore"],
] as const;

const DAY = 86_400_000;

/**
 * The Cases filter bar. The URL holds the filters exactly as the API
 * reads them (dates as UTC instants); dates are shown and entered as days
 * in the user's time zone, and "to" includes that whole day.
 */
export function CaseFilters({
  params,
  options,
  timeZone,
  myUserId,
}: {
  params: Record<string, string>;
  options: CaseOptions;
  timeZone: string;
  myUserId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  function apply(changes: Record<string, string | string[] | null>) {
    const next = new URLSearchParams(params);
    next.delete("cursor");
    for (const [key, value] of Object.entries(changes)) {
      const text = Array.isArray(value) ? value.join(",") : value;
      if (text) next.set(key, text);
      else next.delete(key);
    }
    startTransition(() => {
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    });
  }

  const listOf = (key: string) =>
    params[key] ? params[key].split(",").filter(Boolean) : [];
  const dayOf = (key: string, endExclusive = false) => {
    const iso = params[key];
    if (!iso || Number.isNaN(Date.parse(iso))) return "";
    const at = Date.parse(iso) - (endExclusive ? 1 : 0);
    return formatForUser(at, timeZone, "yyyy-MM-dd");
  };
  const startOf = (day: string) =>
    userInputToUtc(`${day}T00:00`, timeZone).toISOString();
  const afterDay = (day: string) =>
    userInputToUtc(
      `${new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10)}T00:00`,
      timeZone,
    ).toISOString();

  const people = options.members.map((m) => ({
    value: m.id,
    label: m.id === myUserId ? `${m.name} (you)` : m.name,
  }));
  const hasFilters = Object.keys(params).some(
    (k) => k !== "sort" && k !== "cursor",
  );

  return (
    <div
      role="search"
      aria-label="Case filters"
      aria-busy={pending}
      className="flex flex-col gap-3 rounded-lg border p-3"
    >
      <div className="flex flex-wrap items-end gap-3">
        {RANGES.map(([label, from, before]) => (
          <fieldset key={from} className="flex items-end gap-1.5">
            <legend className="mb-1 text-xs font-medium">{label}</legend>
            <div className="grid gap-1">
              <Label htmlFor={`f-${from}`} className="text-xs font-normal">
                From
              </Label>
              <Input
                id={`f-${from}`}
                type="date"
                className="h-8 w-36"
                value={dayOf(from)}
                onChange={(e) =>
                  apply({
                    [from]: e.target.value ? startOf(e.target.value) : null,
                  })
                }
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFor={`f-${before}`} className="text-xs font-normal">
                To
              </Label>
              <Input
                id={`f-${before}`}
                type="date"
                className="h-8 w-36"
                value={dayOf(before, true)}
                onChange={(e) =>
                  apply({
                    [before]: e.target.value ? afterDay(e.target.value) : null,
                  })
                }
              />
            </div>
          </fieldset>
        ))}
        <div className="grid gap-1">
          <Label htmlFor="f-sort" className="text-xs">
            Sort
          </Label>
          <NativeSelect
            id="f-sort"
            className="h-8"
            value={params.sort ?? "created_time:desc"}
            onChange={(e) =>
              apply({
                sort:
                  e.target.value === "created_time:desc"
                    ? null
                    : e.target.value,
              })
            }
          >
            {CASE_SORTS.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {SORT_LABELS[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <FilterMenu
          label="Status"
          options={CASE_STATUSES.map((s) => ({
            value: s,
            label: CASE_STATUS_LABELS[s],
          }))}
          selected={listOf("statuses")}
          onChange={(v) => apply({ statuses: v })}
        />
        <FilterMenu
          label="Priority"
          options={CASE_PRIORITIES.map((p) => ({
            value: p,
            label: CASE_PRIORITY_LABELS[p],
          }))}
          selected={listOf("priorities")}
          onChange={(v) => apply({ priorities: v })}
        />
        <FilterMenu
          label="Type"
          options={CASE_TYPES.map((t) => ({
            value: t,
            label: CASE_TYPE_LABELS[t],
          }))}
          selected={listOf("types")}
          onChange={(v) => apply({ types: v })}
        />
        <FilterMenu
          label="Queue"
          options={options.queues.map((q) => ({ value: q.id, label: q.name }))}
          selected={listOf("queueIds")}
          onChange={(v) => apply({ queueIds: v })}
          emptyText="No queues yet (Settings → Queues)."
        />
        <FilterMenu
          label="Tags"
          options={options.tags.map((t) => ({ value: t.id, label: t.text }))}
          selected={listOf("tagIds")}
          onChange={(v) => apply({ tagIds: v })}
          emptyText="No tags yet."
        />
        <FilterMenu
          label="Without tags"
          options={options.tags.map((t) => ({ value: t.id, label: t.text }))}
          selected={listOf("excludeTagIds")}
          onChange={(v) => apply({ excludeTagIds: v })}
          emptyText="No tags yet."
        />
        <FilterMenu
          label="Assigned to"
          options={people}
          selected={listOf("assignedTo")}
          onChange={(v) => apply({ assignedTo: v })}
        />
        <FilterMenu
          label="Assigned by"
          options={[{ value: BY_RULE, label: "Queue round-robin" }, ...people]}
          selected={listOf("assignedBy")}
          onChange={(v) => apply({ assignedBy: v })}
        />
        <FilterMenu
          label="Created by"
          options={people}
          selected={listOf("createdBy")}
          onChange={(v) => apply({ createdBy: v })}
        />
        {hasFilters ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              startTransition(() =>
                router.replace(
                  params.sort ? `${pathname}?sort=${params.sort}` : pathname,
                  { scroll: false },
                ),
              )
            }
          >
            Clear filters
          </Button>
        ) : null}
      </div>
    </div>
  );
}
