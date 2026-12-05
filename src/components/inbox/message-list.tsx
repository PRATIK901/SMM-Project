"use client";

import {
  CheckIcon,
  CornerDownRightIcon,
  FolderIcon,
  ImageIcon,
  ReplyIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";

import { NetworkBadge } from "@/components/publishing/network-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { formatForUser } from "@/lib/dates";
import type { InboxListItem } from "@/lib/inbox/types";
import { cn } from "@/lib/utils";
import { POST_TYPES } from "@/providers/networks";

import { AuthorAvatar } from "./author-avatar";

export function MessageList({
  items,
  timeZone,
  selectedId,
  onSelect,
  checked,
  onCheck,
  selectable,
  hasNextPage,
  fetchingNext,
  onLoadMore,
}: {
  items: InboxListItem[];
  timeZone: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  checked: Set<string>;
  onCheck: (id: string, value: boolean) => void;
  selectable: boolean;
  hasNextPage: boolean;
  fetchingNext: boolean;
  onLoadMore: () => void;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  const loadMore = useRef(onLoadMore);
  useEffect(() => {
    loadMore.current = onLoadMore;
  });

  // Infinite scroll: load the next page when the end of the list shows.
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore.current();
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasNextPage, items.length]);

  return (
    <div className="flex flex-col">
      <ul aria-label="Messages" className="flex flex-col divide-y">
        {items.map((item) => {
          const author =
            item.fromName ?? item.fromScreenName ?? "Unknown author";
          const current = item.id === selectedId;
          return (
            <li
              key={item.id}
              className={cn(
                "flex items-start gap-2 px-3 py-2",
                current ? "bg-muted" : "hover:bg-muted/50",
              )}
            >
              {selectable ? (
                <Checkbox
                  className="mt-2"
                  checked={checked.has(item.id)}
                  onCheckedChange={(value) => onCheck(item.id, value === true)}
                  aria-label={`Select message from ${author}`}
                />
              ) : null}
              <button
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={current ? "true" : undefined}
                aria-label={`Open message from ${author}`}
                className="flex min-w-0 flex-1 gap-2 text-left"
              >
                <AuthorAvatar name={author} picture={item.fromProfilePicture} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-1.5 text-sm">
                    <span className="truncate font-medium">{author}</span>
                    <time
                      dateTime={item.createdTime}
                      className="ml-auto shrink-0 text-xs text-muted-foreground"
                    >
                      {formatForUser(item.createdTime, timeZone, "MMM d, p")}
                    </time>
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <NetworkBadge network={item.network} />
                    <span className="truncate">
                      {POST_TYPES[item.postType].description} ·{" "}
                      {item.profileName}
                    </span>
                  </span>
                  <span className="line-clamp-2 text-sm">
                    {item.isReply ? (
                      <CornerDownRightIcon
                        className="mr-1 inline size-3.5 text-muted-foreground"
                        aria-label="Reply"
                      />
                    ) : null}
                    {item.title ?? item.text ?? (
                      <span className="text-muted-foreground">No text</span>
                    )}
                  </span>
                  <span className="flex flex-wrap items-center gap-1">
                    {item.mediaCount > 0 ? (
                      <Badge variant="outline">
                        <ImageIcon aria-hidden="true" />
                        {item.mediaCount}
                      </Badge>
                    ) : null}
                    {item.replied ? (
                      <Badge variant="outline">
                        <ReplyIcon aria-hidden="true" />
                        Replied
                      </Badge>
                    ) : null}
                    {item.completed ? (
                      <Badge variant="secondary">
                        <CheckIcon aria-hidden="true" />
                        Completed
                      </Badge>
                    ) : null}
                    {item.caseId ? (
                      <Badge variant="outline">
                        <FolderIcon aria-hidden="true" />
                        In a case
                      </Badge>
                    ) : null}
                    {item.tags.map((t) => (
                      <Badge key={t.id} variant="outline">
                        {t.text}
                      </Badge>
                    ))}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div ref={sentinel} className="flex justify-center p-3">
        {hasNextPage ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={onLoadMore}
            disabled={fetchingNext}
          >
            {fetchingNext ? "Loading…" : "Load more"}
          </Button>
        ) : items.length > 0 ? (
          <p className="text-xs text-muted-foreground">No more messages.</p>
        ) : null}
      </div>
    </div>
  );
}
