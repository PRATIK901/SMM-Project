"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { FilterMenu } from "@/components/inbox/filter-menu";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  DATA_SOURCE_LABELS,
  DATA_SOURCES,
  LISTENING_NETWORK_LABELS,
  SENTIMENTS,
} from "@/lib/listening/fields";
import {
  checkAdvancedFilters,
  type ListeningViewParams,
} from "@/lib/listening/view";

const SENTIMENT_LABELS = {
  POSITIVE: "Positive",
  NEUTRAL: "Neutral",
  NEGATIVE: "Negative",
  UNCLASSIFIED: "Unclassified",
} as const;

/**
 * The Listening filter bar. Everything lives in the URL so the metrics and
 * messages tabs share it. Advanced filters use the doc's syntax and are
 * checked here with the same parser the server uses.
 */
export function ListeningFilters({
  idPrefix,
  params,
  view,
  networks,
  timeZone,
}: {
  /** Element id prefix, unique per tab (both tabs can stay mounted). */
  idPrefix: string;
  params: Record<string, string>;
  view: ListeningViewParams;
  /** The topic's networks. */
  networks: readonly (keyof typeof LISTENING_NETWORK_LABELS)[];
  timeZone: string;
}) {
  const router = useRouter();
  const uid = idPrefix;
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState(view.from);
  const [to, setTo] = useState(view.to);
  const [q, setQ] = useState(view.q);
  const [advanced, setAdvanced] = useState(view.advanced.join("\n"));
  const [advancedError, setAdvancedError] = useState<string | null>(null);

  const apply = (changes: Record<string, string | string[] | null>) => {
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

  const submit = () => {
    const lines = advanced
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const problem = checkAdvancedFilters(lines, timeZone);
    setAdvancedError(problem);
    if (problem) return;
    apply({ from, to, q: q.trim(), f: lines.join("\n") });
  };

  return (
    <form
      aria-label="Listening filters"
      aria-busy={pending}
      className="flex flex-col gap-3 rounded-lg border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-from`}>From</Label>
          <Input
            id={`${uid}-from`}
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className="w-40"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-to`}>To</Label>
          <Input
            id={`${uid}-to`}
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            className="w-40"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-q`}>Search text</Label>
          <Input
            id={`${uid}-q`}
            type="search"
            value={q}
            placeholder='e.g. price OR "cold brew"'
            onChange={(e) => setQ(e.target.value)}
            className="w-56"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Networks</span>
          <FilterMenu
            label={view.networks.length === 0 ? "All networks" : "Networks"}
            options={networks.map((n) => ({
              value: n,
              label: LISTENING_NETWORK_LABELS[n],
            }))}
            selected={view.networks}
            onChange={(values) => apply({ networks: values })}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">Sentiment</span>
          <FilterMenu
            label={view.sentiments.length === 0 ? "Any sentiment" : "Sentiment"}
            options={SENTIMENTS.map((s) => ({
              value: s,
              label: SENTIMENT_LABELS[s],
            }))}
            selected={view.sentiments}
            onChange={(values) => apply({ sentiments: values })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${uid}-source`}>Data</Label>
          <NativeSelect
            id={`${uid}-source`}
            value={view.source}
            onChange={(e) =>
              apply({
                source: e.target.value === "all" ? null : e.target.value,
              })
            }
          >
            {DATA_SOURCES.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {DATA_SOURCE_LABELS[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {networks.includes("BLUESKY") ? (
          <label
            htmlFor={`${uid}-reposts`}
            className="flex items-center gap-2 pb-2 text-sm"
          >
            <Checkbox
              id={`${uid}-reposts`}
              checked={view.reposts}
              onCheckedChange={(checked) =>
                apply({ reposts: checked ? "1" : null })
              }
            />
            Include Bluesky reposts
          </label>
        ) : null}
      </div>
      <details open={view.advanced.length > 0 || undefined}>
        <summary className="cursor-pointer text-sm text-muted-foreground">
          Advanced filters
        </summary>
        <div className="mt-2 grid gap-1.5">
          <Label htmlFor={`${uid}-advanced`}>
            One filter per line, e.g. likes.gt(10), location.country.eq(US,GB)
            or visual_media.exists(true)
          </Label>
          <Textarea
            id={`${uid}-advanced`}
            rows={3}
            className="font-mono text-xs"
            value={advanced}
            aria-invalid={advancedError ? true : undefined}
            aria-describedby={
              advancedError ? `${uid}-advanced-error` : undefined
            }
            onChange={(e) => setAdvanced(e.target.value)}
          />
          {advancedError ? (
            <p
              id={`${uid}-advanced-error`}
              className="text-sm text-destructive"
            >
              {advancedError}
            </p>
          ) : null}
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          Apply
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => {
            setQ("");
            setAdvanced("");
            setAdvancedError(null);
            startTransition(() => router.replace(pathname, { scroll: false }));
          }}
        >
          Clear filters
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Dates are in {timeZone}. Bluesky reposts are left out of volume unless
        included.
      </p>
    </form>
  );
}
