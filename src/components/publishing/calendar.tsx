"use client";

import {
  ChevronLeftIcon,
  ChevronRightIcon,
  FileTextIcon,
  FilmIcon,
  ImageIcon,
} from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type DragEvent, useState, useTransition } from "react";
import { toast } from "sonner";

import {
  deleteDeliveryAction,
  deletePostAction,
  rescheduleDeliveryAction,
} from "@/app/app/publishing/actions";
import { ConfirmButton } from "@/components/settings/confirm-button";
import { FormDialog } from "@/components/settings/form-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import type { MediaType, Network } from "@/generated/prisma/enums";
import { userInputToUtc } from "@/lib/dates";
import {
  CALENDAR_STATUS_LABELS,
  CALENDAR_STATUSES,
  type CalendarStatus,
} from "@/lib/publishing/schemas";
import { cn } from "@/lib/utils";

import { NetworkBadge } from "./network-badge";

export type CalendarView = "month" | "week" | "list";

export interface CalendarItem {
  id: string;
  postId: string;
  status: CalendarStatus;
  /** Local day and time in the workspace time zone. */
  day: string;
  time: string;
  profileName: string;
  network: Network;
  networkLabel: string;
  text: string;
  thumbUrl: string | null;
  mediaType: MediaType | null;
  mediaCount: number;
  error: string | null;
}

export interface UndatedDraft {
  postId: string;
  text: string;
  profiles: { name: string; network: Network }[];
  thumbUrl: string | null;
  mediaType: MediaType | null;
  mediaCount: number;
  updated: string;
}

export interface CalendarFilters {
  profile: string;
  group: string;
  tag: string;
  status: CalendarStatus | "";
}

type Option = { id: string; label: string };

const STATUS_STYLES: Record<CalendarStatus, string> = {
  DRAFT: "border-dashed",
  SCHEDULED: "",
  PUBLISHED: "opacity-75",
  FAILED: "border-destructive",
};

const TYPE_ICONS = {
  PHOTO: ImageIcon,
  VIDEO: FilmIcon,
  DOCUMENT: FileTextIcon,
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** Only unsent deliveries can move (a failed one is retried). */
const movable = (item: CalendarItem) => item.status !== "PUBLISHED";

function Thumb({
  url,
  mediaType,
  count,
}: {
  url: string | null;
  mediaType: MediaType | null;
  count: number;
}) {
  if (!mediaType) return null;
  const Icon = TYPE_ICONS[mediaType];
  return (
    <span className="relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded bg-muted">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <Icon className="size-3.5 text-muted-foreground" aria-hidden="true" />
      )}
      {count > 1 ? (
        <span className="absolute right-0 bottom-0 bg-background/80 px-0.5 text-[9px] leading-none">
          {count}
        </span>
      ) : null}
    </span>
  );
}

function Chip({
  item,
  canEdit,
  onOpen,
  compact,
}: {
  item: CalendarItem;
  canEdit: boolean;
  onOpen: (item: CalendarItem) => void;
  compact?: boolean;
}) {
  const draggable = canEdit && movable(item);
  return (
    <button
      type="button"
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", item.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={() => onOpen(item)}
      aria-label={`${item.time} ${item.networkLabel} ${item.profileName}: ${CALENDAR_STATUS_LABELS[item.status]}. ${item.text || "No text"}`}
      className={cn(
        "flex w-full items-center gap-1 rounded border bg-card px-1 py-0.5 text-left text-xs hover:bg-accent",
        STATUS_STYLES[item.status],
        draggable && "cursor-grab",
      )}
    >
      <NetworkBadge network={item.network} />
      <Thumb
        url={item.thumbUrl}
        mediaType={item.mediaType}
        count={item.mediaCount}
      />
      <span className="shrink-0 tabular-nums">{item.time}</span>
      {!compact ? (
        <span className="min-w-0 truncate text-muted-foreground">
          {item.text || item.profileName}
        </span>
      ) : null}
      {item.status !== "SCHEDULED" ? (
        <span className="sr-only">{CALENDAR_STATUS_LABELS[item.status]}</span>
      ) : null}
    </button>
  );
}

function StatusBadge({ status }: { status: CalendarStatus }) {
  return (
    <Badge
      variant={
        status === "FAILED"
          ? "destructive"
          : status === "DRAFT"
            ? "outline"
            : "secondary"
      }
    >
      {CALENDAR_STATUS_LABELS[status]}
    </Badge>
  );
}

export function PublishingCalendar({
  view,
  title,
  days,
  month,
  today,
  items,
  undated,
  timeZone,
  canEdit,
  filters,
  anchor,
  links,
  options,
}: {
  view: CalendarView;
  title: string;
  days: string[];
  /** "yyyy-MM" being shown (month view dims other months' days). */
  month: string;
  today: string;
  items: CalendarItem[];
  undated: UndatedDraft[];
  timeZone: string;
  canEdit: boolean;
  filters: CalendarFilters;
  anchor: string;
  links: Record<"prev" | "next" | "today" | CalendarView, string>;
  options: { profiles: Option[]; groups: Option[]; tags: Option[] };
}) {
  const router = useRouter();
  const [open, setOpen] = useState<CalendarItem | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const byDay = new Map<string, CalendarItem[]>();
  for (const item of items) {
    byDay.set(item.day, [...(byDay.get(item.day) ?? []), item]);
  }

  function reschedule(deliveryId: string, localDay: string, hour?: number) {
    const item = items.find((i) => i.id === deliveryId);
    if (!item || !movable(item)) return;
    const [h, m] = item.time.split(":");
    const time = `${hour === undefined ? h : String(hour).padStart(2, "0")}:${m}`;
    if (localDay === item.day && time === item.time) return;
    const utc = userInputToUtc(`${localDay}T${time}`, timeZone).toISOString();
    startTransition(async () => {
      const result = await rescheduleDeliveryAction({
        deliveryId,
        scheduledTime: utc,
      });
      if (result.ok) {
        toast.success(`Moved to ${localDay} ${time}.`);
        router.refresh();
      } else {
        toast.error(
          result.error ??
            Object.values(result.fieldErrors ?? {})[0] ??
            "Couldn't reschedule.",
        );
      }
    });
  }

  const dropProps = (key: string, localDay: string, hour?: number) =>
    canEdit
      ? {
          onDragOver: (e: DragEvent) => {
            e.preventDefault();
            setOver(key);
          },
          onDragLeave: () => setOver((k) => (k === key ? null : k)),
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            setOver(null);
            const id = e.dataTransfer.getData("text/plain");
            if (id) reschedule(id, localDay, hour);
          },
          "data-drop-day": localDay,
          ...(hour === undefined ? {} : { "data-drop-hour": hour }),
        }
      : {};

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Link
            href={links.prev}
            aria-label="Previous"
            className={buttonVariants({ variant: "outline", size: "icon-sm" })}
          >
            <ChevronLeftIcon aria-hidden="true" />
          </Link>
          <Link
            href={links.today}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Today
          </Link>
          <Link
            href={links.next}
            aria-label="Next"
            className={buttonVariants({ variant: "outline", size: "icon-sm" })}
          >
            <ChevronRightIcon aria-hidden="true" />
          </Link>
          <h2 className="text-lg font-semibold" aria-live="polite">
            {title}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <nav
            aria-label="Calendar view"
            className="flex rounded-md border p-0.5"
          >
            {(["month", "week", "list"] as const).map((v) => (
              <Link
                key={v}
                href={links[v]}
                aria-current={view === v ? "page" : undefined}
                className={cn(
                  "rounded px-2 py-1 text-sm capitalize",
                  view === v
                    ? "bg-secondary font-medium"
                    : "text-muted-foreground",
                )}
              >
                {v}
              </Link>
            ))}
          </nav>
          {canEdit ? (
            <Link href="/app/publishing/new" className={buttonVariants()}>
              New post
            </Link>
          ) : null}
        </div>
      </div>

      <Form
        key={JSON.stringify(filters)}
        action="/app/publishing"
        aria-label="Filter posts"
        className="flex flex-wrap items-end gap-2"
      >
        <input type="hidden" name="view" value={view} />
        <input type="hidden" name="date" value={anchor} />
        {(
          [
            ["profile", "Profile", options.profiles],
            ["group", "Group", options.groups],
            ["tag", "Tag", options.tags],
          ] as const
        ).map(([name, label, list]) => (
          <div key={name} className="flex flex-col gap-1">
            <Label htmlFor={`filter-${name}`}>{label}</Label>
            <NativeSelect
              id={`filter-${name}`}
              name={name}
              defaultValue={filters[name]}
            >
              <NativeSelectOption value="">All</NativeSelectOption>
              {list.map((o) => (
                <NativeSelectOption key={o.id} value={o.id}>
                  {o.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
        ))}
        <div className="flex flex-col gap-1">
          <Label htmlFor="filter-status">Status</Label>
          <NativeSelect
            id="filter-status"
            name="status"
            defaultValue={filters.status}
          >
            <NativeSelectOption value="">All</NativeSelectOption>
            {CALENDAR_STATUSES.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {CALENDAR_STATUS_LABELS[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="secondary">
          Apply
        </Button>
        {Object.values(filters).some(Boolean) ? (
          <Link
            href={`/app/publishing?view=${view}&date=${anchor}`}
            className={buttonVariants({ variant: "ghost" })}
          >
            Clear filters
          </Link>
        ) : null}
      </Form>

      <p className="text-xs text-muted-foreground">
        Times are in {timeZone.replaceAll("_", " ")}.
        {canEdit ? " Drag a post to another day or hour to reschedule it." : ""}
      </p>

      {view === "month" ? (
        <div
          role="grid"
          aria-label={title}
          className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border"
        >
          {WEEKDAYS.map((d) => (
            <div
              key={d}
              role="columnheader"
              className="bg-muted px-2 py-1 text-xs font-medium"
            >
              {d}
            </div>
          ))}
          {days.map((d) => {
            const dayItems = byDay.get(d) ?? [];
            const inMonth = d.startsWith(month);
            return (
              <div
                key={d}
                role="gridcell"
                aria-label={d}
                {...dropProps(d, d)}
                className={cn(
                  "flex min-h-28 flex-col gap-1 bg-background p-1",
                  !inMonth && "bg-muted/40 text-muted-foreground",
                  over === d && "bg-primary/10",
                )}
              >
                <span
                  className={cn(
                    "self-end rounded px-1 text-xs tabular-nums",
                    d === today && "bg-primary text-primary-foreground",
                  )}
                >
                  {Number(d.slice(8))}
                </span>
                {dayItems.slice(0, 4).map((item) => (
                  <Chip
                    key={item.id}
                    item={item}
                    canEdit={canEdit}
                    onOpen={setOpen}
                    compact
                  />
                ))}
                {dayItems.length > 4 ? (
                  <Link
                    href={`/app/publishing?view=week&date=${d}`}
                    className="text-xs text-muted-foreground underline"
                  >
                    +{dayItems.length - 4} more
                  </Link>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {view === "week" ? (
        <div className="overflow-x-auto rounded-lg border">
          <div
            role="grid"
            aria-label={title}
            className="grid min-w-[56rem] grid-cols-[3.5rem_repeat(7,1fr)]"
          >
            <div className="border-b bg-muted" />
            {days.map((d, i) => (
              <div
                key={d}
                role="columnheader"
                className={cn(
                  "border-b border-l bg-muted px-2 py-1 text-xs font-medium",
                  d === today && "text-primary",
                )}
              >
                {WEEKDAYS[i]} {Number(d.slice(8))}
              </div>
            ))}
            {HOURS.map((h) => (
              <div key={h} className="contents">
                <div className="border-b px-1 py-1 text-right text-[10px] text-muted-foreground tabular-nums">
                  {String(h).padStart(2, "0")}:00
                </div>
                {days.map((d) => {
                  const key = `${d}-${h}`;
                  const cellItems = (byDay.get(d) ?? []).filter(
                    (i) => Number(i.time.slice(0, 2)) === h,
                  );
                  return (
                    <div
                      key={key}
                      role="gridcell"
                      aria-label={`${d} ${String(h).padStart(2, "0")}:00`}
                      {...dropProps(key, d, h)}
                      className={cn(
                        "flex min-h-10 flex-col gap-0.5 border-b border-l p-0.5",
                        over === key && "bg-primary/10",
                      )}
                    >
                      {cellItems.map((item) => (
                        <Chip
                          key={item.id}
                          item={item}
                          canEdit={canEdit}
                          onOpen={setOpen}
                        />
                      ))}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {view === "list" ? (
        <div className="flex flex-col gap-6">
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No posts this month.
            </p>
          ) : (
            <ol className="flex flex-col gap-4" aria-label="Posts">
              {days
                .filter((d) => byDay.has(d))
                .map((d) => (
                  <li key={d} className="flex flex-col gap-2">
                    <h3 className="text-sm font-medium">{d}</h3>
                    <ul className="flex flex-col gap-1">
                      {byDay.get(d)!.map((item) => (
                        <li key={item.id} className="flex items-center gap-2">
                          <div className="min-w-0 flex-1">
                            <Chip
                              item={item}
                              canEdit={false}
                              onOpen={setOpen}
                            />
                          </div>
                          <StatusBadge status={item.status} />
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
            </ol>
          )}
          {undated.length > 0 ? (
            <section
              aria-labelledby="undated-heading"
              className="flex flex-col gap-2"
            >
              <h3 id="undated-heading" className="text-sm font-medium">
                Drafts without a send time
              </h3>
              <ul className="flex flex-col gap-1">
                {undated.map((draft) => (
                  <li
                    key={draft.postId}
                    className="flex items-center gap-2 rounded border px-2 py-1 text-sm"
                  >
                    {draft.profiles.map((p, i) => (
                      <NetworkBadge key={i} network={p.network} />
                    ))}
                    <Thumb
                      url={draft.thumbUrl}
                      mediaType={draft.mediaType}
                      count={draft.mediaCount}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {draft.text || "No text"}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Edited {draft.updated}
                    </span>
                    {canEdit ? (
                      <Link
                        href={`/app/publishing/posts/${draft.postId}`}
                        className={buttonVariants({
                          variant: "ghost",
                          size: "sm",
                        })}
                      >
                        Edit
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      ) : null}

      <FormDialog
        open={open !== null}
        onOpenChange={(next) => !next && setOpen(null)}
        title={open ? `${open.networkLabel} · ${open.profileName}` : ""}
        description={open ? `${open.day} at ${open.time}` : undefined}
      >
        {open ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <StatusBadge status={open.status} />
              {open.mediaCount > 0 ? (
                <span className="text-xs text-muted-foreground">
                  {open.mediaCount} file{open.mediaCount === 1 ? "" : "s"}
                </span>
              ) : null}
            </div>
            <p className="text-sm whitespace-pre-wrap">
              {open.text || "No text."}
            </p>
            {open.error ? (
              <p className="text-sm text-destructive">Failed: {open.error}</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {open.status === "PUBLISHED" ? (
                <Link
                  href="/app/publishing/sent"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  See sent posts
                </Link>
              ) : canEdit ? (
                <>
                  <Link
                    href={`/app/publishing/posts/${open.postId}`}
                    className={buttonVariants({ size: "sm" })}
                  >
                    Edit post
                  </Link>
                  <ConfirmButton
                    label="Delete this one"
                    variant="outline"
                    title="Delete this scheduled post?"
                    description={`Only ${open.profileName} at ${open.day} ${open.time} is removed; the post's other profiles and times stay.`}
                    confirmLabel="Delete"
                    success="Deleted."
                    action={async () => {
                      const result = await deleteDeliveryAction({
                        deliveryId: open.id,
                      });
                      if (result.ok) setOpen(null);
                      return result;
                    }}
                  />
                  <ConfirmButton
                    label="Delete whole post"
                    variant="outline"
                    title="Delete the whole post?"
                    description="Every profile and send time on this post is removed."
                    confirmLabel="Delete post"
                    success="Post deleted."
                    action={async () => {
                      const result = await deletePostAction({
                        postId: open.postId,
                      });
                      if (result.ok) setOpen(null);
                      return result;
                    }}
                  />
                </>
              ) : null}
            </div>
          </div>
        ) : null}
      </FormDialog>
    </div>
  );
}
