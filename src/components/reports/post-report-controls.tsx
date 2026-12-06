"use client";

import { FilterMenu } from "@/components/inbox/filter-menu";
import type { FilterOption } from "@/components/inbox/filter-menu";
import {
  CONTENT_CATEGORY_LABELS,
  type PostColumn,
} from "@/lib/analytics/reports";

import { ReportFilters } from "./report-filters";

/** Profiles, dates, and the Post Performance filters and columns. */
export function PostReportControls({
  params,
  profileOptions,
  period,
  tags,
  postTypes,
  columns,
  selected,
}: {
  params: Record<string, string>;
  profileOptions: FilterOption[];
  period: { start: string; end: string };
  tags: { id: string; text: string }[];
  postTypes: { value: string; label: string }[];
  columns: PostColumn[];
  selected: string[];
}) {
  const list = (key: string) =>
    params[key] ? params[key].split(",").filter(Boolean) : [];
  return (
    <ReportFilters
      params={params}
      profileOptions={profileOptions}
      period={period}
    >
      {(apply) => (
        <>
          <FilterMenu
            label="Tags"
            options={tags.map((t) => ({ value: t.id, label: t.text }))}
            selected={list("tags")}
            onChange={(v) => apply({ tags: v })}
            emptyText="No tags in this workspace."
          />
          <FilterMenu
            label="Post types"
            options={postTypes}
            selected={list("postTypes")}
            onChange={(v) => apply({ postTypes: v })}
          />
          <FilterMenu
            label="Content"
            options={Object.entries(CONTENT_CATEGORY_LABELS).map(
              ([value, label]) => ({ value, label }),
            )}
            selected={list("categories")}
            onChange={(v) => apply({ categories: v })}
          />
          <FilterMenu
            label="Columns"
            options={columns.map((c) => ({
              value: c.key,
              label: `${c.label}${c.premium ? " (Premium)" : ""}`,
              group: c.key.startsWith("calc:") ? "Calculated" : "Metrics",
            }))}
            selected={selected}
            onChange={(v) => apply({ columns: v })}
          />
        </>
      )}
    </ReportFilters>
  );
}
