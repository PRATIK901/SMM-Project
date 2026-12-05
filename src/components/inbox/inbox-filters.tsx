"use client";

import { XIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import type { Network, PostType } from "@/generated/prisma/enums";
import { userInputToUtc } from "@/lib/dates";
import { inboxFiltersToParams } from "@/lib/inbox/filters";
import { NETWORK_LABELS, POST_TYPES } from "@/providers/networks";

import { FilterMenu } from "./filter-menu";
import { languageName } from "./labels";

export interface InboxOptions {
  groups: { id: string; name: string; profileIds: string[] }[];
  profiles: { id: string; name: string; network: Network }[];
  tags: { id: string; text: string }[];
  languages: string[];
  /** For Create case. */
  queues: { id: string; name: string; autoAssign: boolean }[];
}

/** What the filter bar holds; dates are "yyyy-MM-dd" in the user's zone. */
export interface FilterState {
  groupId: string;
  profileIds: string[];
  createdFrom: string;
  createdTo: string;
  postTypes: string[];
  tagIds: string[];
  languages: string[];
  fromGuid: string;
  actionSince: string;
  sort: "desc" | "asc";
}

export const EMPTY_FILTERS: FilterState = {
  groupId: "",
  profileIds: [],
  createdFrom: "",
  createdTo: "",
  postTypes: [],
  tagIds: [],
  languages: [],
  fromGuid: "",
  actionSince: "",
  sort: "desc",
};

function startOfDay(date: string, timeZone: string) {
  return userInputToUtc(`${date}T00:00`, timeZone);
}

function nextDay(date: string) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** The filters as the API's query string. "To" includes that whole day. */
export function filtersToQuery(state: FilterState, timeZone: string): string {
  return inboxFiltersToParams({
    groupId: state.groupId || undefined,
    profileIds: state.profileIds,
    createdFrom: state.createdFrom
      ? startOfDay(state.createdFrom, timeZone)
      : undefined,
    createdBefore: state.createdTo
      ? startOfDay(nextDay(state.createdTo), timeZone)
      : undefined,
    postTypes: state.postTypes,
    tagIds: state.tagIds,
    languages: state.languages,
    fromGuids: state.fromGuid ? [state.fromGuid] : [],
    actionSince: state.actionSince
      ? startOfDay(state.actionSince, timeZone)
      : undefined,
    sort: state.sort,
  }).toString();
}

export function InboxFilters({
  options,
  value,
  onChange,
}: {
  options: InboxOptions;
  value: FilterState;
  onChange: (next: FilterState) => void;
}) {
  const set = (patch: Partial<FilterState>) => onChange({ ...value, ...patch });
  const group = options.groups.find((g) => g.id === value.groupId);
  const profiles = group
    ? options.profiles.filter((p) => group.profileIds.includes(p.id))
    : options.profiles;
  // Post types of the networks in view (selected profiles, else all shown).
  const networks = new Set(
    (value.profileIds.length > 0
      ? profiles.filter((p) => value.profileIds.includes(p.id))
      : profiles
    ).map((p) => p.network),
  );
  const postTypeOptions = (Object.keys(POST_TYPES) as PostType[])
    .filter((t) => networks.has(POST_TYPES[t].network))
    .map((t) => ({
      value: t,
      label: POST_TYPES[t].description,
      group: NETWORK_LABELS[POST_TYPES[t].network],
    }));
  const [sender, setSender] = useState(value.fromGuid);
  const [senderFor, setSenderFor] = useState(value.fromGuid);
  if (senderFor !== value.fromGuid) {
    // The sender was set elsewhere ("More from this sender").
    setSenderFor(value.fromGuid);
    setSender(value.fromGuid);
  }
  const active =
    JSON.stringify({ ...value, sort: "desc" }) !==
    JSON.stringify(EMPTY_FILTERS);

  return (
    <div
      role="search"
      aria-label="Message filters"
      className="flex flex-col gap-3 rounded-lg border p-3"
    >
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <Label htmlFor="inbox-group" className="text-xs">
            Group
          </Label>
          <NativeSelect
            id="inbox-group"
            value={value.groupId}
            onChange={(e) => {
              const next = options.groups.find((g) => g.id === e.target.value);
              set({
                groupId: e.target.value,
                // Profiles must belong to the group (as in the doc).
                profileIds: next
                  ? value.profileIds.filter((id) =>
                      next.profileIds.includes(id),
                    )
                  : value.profileIds,
              });
            }}
          >
            <NativeSelectOption value="">All groups</NativeSelectOption>
            {options.groups.map((g) => (
              <NativeSelectOption key={g.id} value={g.id}>
                {g.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="inbox-from" className="text-xs">
            Created from
          </Label>
          <Input
            id="inbox-from"
            type="date"
            value={value.createdFrom}
            onChange={(e) => set({ createdFrom: e.target.value })}
            className="h-8 w-40"
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="inbox-to" className="text-xs">
            Created to
          </Label>
          <Input
            id="inbox-to"
            type="date"
            value={value.createdTo}
            onChange={(e) => set({ createdTo: e.target.value })}
            className="h-8 w-40"
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="inbox-action-since" className="text-xs">
            Has action since
          </Label>
          <Input
            id="inbox-action-since"
            type="date"
            value={value.actionSince}
            onChange={(e) => set({ actionSince: e.target.value })}
            className="h-8 w-40"
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="inbox-sender" className="text-xs">
            Sender ID
          </Label>
          <Input
            id="inbox-sender"
            value={sender}
            placeholder="e.g. a from.guid"
            onChange={(e) => setSender(e.target.value)}
            onBlur={() => set({ fromGuid: sender.trim() })}
            onKeyDown={(e) => {
              if (e.key === "Enter") set({ fromGuid: sender.trim() });
            }}
            className="h-8 w-48"
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="inbox-sort" className="text-xs">
            Sort
          </Label>
          <NativeSelect
            id="inbox-sort"
            value={value.sort}
            onChange={(e) =>
              set({ sort: e.target.value === "asc" ? "asc" : "desc" })
            }
          >
            <NativeSelectOption value="desc">Newest first</NativeSelectOption>
            <NativeSelectOption value="asc">Oldest first</NativeSelectOption>
          </NativeSelect>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <FilterMenu
          label="Profiles"
          options={profiles.map((p) => ({
            value: p.id,
            label: p.name,
            group: NETWORK_LABELS[p.network],
          }))}
          selected={value.profileIds}
          onChange={(profileIds) => set({ profileIds })}
          emptyText="This group has no profiles."
        />
        <FilterMenu
          label="Message types"
          options={postTypeOptions}
          selected={value.postTypes}
          onChange={(postTypes) => set({ postTypes })}
          emptyText="Add a profile to filter by message type."
        />
        <FilterMenu
          label="Tags"
          options={options.tags.map((t) => ({ value: t.id, label: t.text }))}
          selected={value.tagIds}
          onChange={(tagIds) => set({ tagIds })}
          emptyText="No tags yet."
        />
        <FilterMenu
          label="Languages"
          options={options.languages.map((code) => ({
            value: code,
            label: languageName(code),
          }))}
          selected={value.languages}
          onChange={(languages) => set({ languages })}
          emptyText="No messages yet."
        />
        {value.fromGuid ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => set({ fromGuid: "" })}
          >
            Sender: {value.fromGuid}
            <XIcon aria-label="Clear sender" />
          </Button>
        ) : null}
        {active ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onChange({ ...EMPTY_FILTERS, sort: value.sort })}
          >
            Clear filters
          </Button>
        ) : null}
      </div>
    </div>
  );
}
