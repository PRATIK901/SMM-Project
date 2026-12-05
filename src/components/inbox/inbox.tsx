"use client";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CheckIcon, ChevronDownIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  completeMessagesAction,
  tagMessagesAction,
} from "@/app/app/inbox/actions";
import { FormAlert } from "@/components/forms/form-alert";
import { useAction } from "@/components/settings/use-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { InboxPage } from "@/lib/inbox/types";
import { cn } from "@/lib/utils";

import { fetchInboxJson, inboxKeys } from "./api";
import { CaseDialog } from "./case-dialog";
import {
  EMPTY_FILTERS,
  type FilterState,
  filtersToQuery,
  InboxFilters,
  type InboxOptions,
} from "./inbox-filters";
import { MessageDetail } from "./message-detail";
import { MessageList } from "./message-list";
import { type InboxChange, useInboxRealtime } from "./use-inbox-realtime";

export function Inbox({
  workspaceId,
  timeZone,
  options,
  canAct,
  canCase,
  initialMessageId,
}: {
  workspaceId: string;
  timeZone: string;
  options: InboxOptions;
  canAct: boolean;
  canCase: boolean;
  initialMessageId: string | null;
}) {
  const queryClient = useQueryClient();
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [selectedId, setSelectedId] = useState<string | null>(initialMessageId);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [caseMode, setCaseMode] = useState<"new" | "existing" | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const { pending, run } = useAction();
  const query = filtersToQuery(filters, timeZone);

  const list = useInfiniteQuery({
    queryKey: inboxKeys.list(query),
    queryFn: ({ pageParam }) =>
      fetchInboxJson<InboxPage>(
        `/api/inbox/messages?${query}${
          pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ""
        }`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.paging?.nextCursor ?? null,
  });
  const items = useMemo(
    () => list.data?.pages.flatMap((p) => p.data) ?? [],
    [list.data],
  );

  // Live updates: refetch what's on screen shortly after a change.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const status = useInboxRealtime(workspaceId, (change: InboxChange) => {
    if (change.event === "INSERT" && change.count > 0) {
      setAnnouncement(
        change.count === 1
          ? "1 new message arrived."
          : `${change.count} new messages arrived.`,
      );
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: inboxKeys.all });
    }, 300);
  });
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // Keep ?message= in the address bar so the open message can be shared.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedId) url.searchParams.set("message", selectedId);
    else url.searchParams.delete("message");
    window.history.replaceState(null, "", url);
  }, [selectedId]);

  const changeFilters = (next: FilterState) => {
    setFilters(next);
    setChecked(new Set());
  };
  const check = (id: string, value: boolean) =>
    setChecked((current) => {
      const next = new Set(current);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
  const allChecked = items.length > 0 && items.every((i) => checked.has(i.id));
  const selection = [...checked].slice(0, 100);
  const afterBulk = () => {
    setChecked(new Set());
    void queryClient.invalidateQueries({ queryKey: inboxKeys.all });
  };

  return (
    <div className="flex flex-col gap-3">
      <InboxFilters
        options={options}
        value={filters}
        onChange={changeFilters}
      />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge
          variant={status === "live" ? "secondary" : "outline"}
          aria-label={
            status === "live"
              ? "Live updates on"
              : status === "connecting"
                ? "Connecting to live updates"
                : "Live updates unavailable"
          }
        >
          {status === "live"
            ? "Live"
            : status === "connecting"
              ? "Connecting…"
              : "Offline"}
        </Badge>
        <p role="status" aria-live="polite" className="text-muted-foreground">
          {announcement}
        </p>
        {canAct && checked.size > 0 ? (
          <div
            role="toolbar"
            aria-label="Bulk actions"
            className="ml-auto flex flex-wrap items-center gap-2"
          >
            <span>{checked.size} selected</span>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button size="sm" variant="outline" disabled={pending} />
                }
              >
                Tag
                <ChevronDownIcon aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-56">
                {options.tags.length === 0 ? (
                  <p className="p-2 text-sm text-muted-foreground">
                    No tags yet.
                  </p>
                ) : (
                  options.tags.map((tag) => (
                    <DropdownMenuItem
                      key={tag.id}
                      onClick={() =>
                        run(
                          () =>
                            tagMessagesAction({
                              messageIds: selection,
                              tagIds: [tag.id],
                            }),
                          {
                            success: `Tagged “${tag.text}”.`,
                            onSuccess: afterBulk,
                          },
                        )
                      }
                    >
                      {tag.text}
                    </DropdownMenuItem>
                  ))
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() =>
                run(() => completeMessagesAction({ messageIds: selection }), {
                  success: "Marked complete.",
                  onSuccess: afterBulk,
                })
              }
            >
              <CheckIcon aria-hidden="true" />
              Complete
            </Button>
            {canCase ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setCaseMode("new")}
                >
                  Create case
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setCaseMode("existing")}
                >
                  Add to case
                </Button>
              </>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setChecked(new Set())}
            >
              Clear selection
            </Button>
          </div>
        ) : null}
      </div>

      <div className="grid min-h-0 gap-3 md:grid-cols-[minmax(18rem,26rem)_1fr]">
        <section
          aria-label="Message list"
          className={cn(
            "flex h-[calc(100dvh-20rem)] min-h-96 flex-col overflow-hidden rounded-lg border",
            selectedId ? "hidden md:flex" : "flex",
          )}
        >
          {canAct && items.length > 0 ? (
            <label className="flex items-center gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
              <Checkbox
                checked={allChecked}
                onCheckedChange={(value) =>
                  setChecked(
                    value === true
                      ? new Set(items.map((i) => i.id))
                      : new Set(),
                  )
                }
              />
              Select all loaded
            </label>
          ) : null}
          <div className="flex-1 overflow-y-auto">
            {list.isPending ? (
              <p className="p-4 text-sm text-muted-foreground">
                Loading messages…
              </p>
            ) : list.isError ? (
              <div className="p-4">
                <FormAlert message={list.error.message} />
              </div>
            ) : items.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">
                No messages match these filters.
              </p>
            ) : (
              <MessageList
                items={items}
                timeZone={timeZone}
                selectedId={selectedId}
                onSelect={setSelectedId}
                checked={checked}
                onCheck={check}
                selectable={canAct}
                hasNextPage={list.hasNextPage}
                fetchingNext={list.isFetchingNextPage}
                onLoadMore={() => {
                  if (list.hasNextPage && !list.isFetchingNextPage) {
                    void list.fetchNextPage();
                  }
                }}
              />
            )}
          </div>
        </section>

        <section
          aria-label="Message"
          className={cn(
            "h-[calc(100dvh-20rem)] min-h-96 overflow-y-auto rounded-lg border",
            selectedId ? "block" : "hidden md:block",
          )}
        >
          {selectedId ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                className="m-2 md:hidden"
                onClick={() => setSelectedId(null)}
              >
                <ArrowLeftIcon aria-hidden="true" />
                Back to messages
              </Button>
              <MessageDetail
                messageId={selectedId}
                timeZone={timeZone}
                groups={options.groups}
                queues={options.queues}
                currentGroupId={filters.groupId || null}
                onFilterSender={(guid) =>
                  changeFilters({ ...filters, fromGuid: guid })
                }
              />
            </>
          ) : (
            <p className="p-4 text-sm text-muted-foreground">
              Select a message to see it here.
            </p>
          )}
        </section>
      </div>

      {caseMode ? (
        <CaseDialog
          open
          onOpenChange={(open) => !open && setCaseMode(null)}
          mode={caseMode}
          messageIds={selection}
          groups={options.groups}
          queues={options.queues}
          defaultGroupId={filters.groupId || null}
          onDone={() => setChecked(new Set())}
        />
      ) : null}
    </div>
  );
}
