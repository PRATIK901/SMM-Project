import {
  addDays,
  addMonths,
  addWeeks,
  format,
  isValid,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/app/page-header";
import {
  type CalendarFilters,
  type CalendarItem,
  type CalendarView,
  PublishingCalendar,
} from "@/components/publishing/calendar";
import { can } from "@/lib/auth/permissions";
import {
  BROWSER_IMAGE_TYPES,
  type MediaContentType,
} from "@/lib/media/content-types";
import {
  CALENDAR_STATUSES,
  type CalendarStatus,
  calendarStatus,
} from "@/lib/publishing/schemas";
import { NETWORK_LABELS } from "@/providers/networks";
import { requireWorkspacePage } from "@/server/auth/responses";
import { listGroups } from "@/server/repositories/groups";
import {
  listCalendarDeliveries,
  listUndatedDrafts,
} from "@/server/repositories/publishing";
import { listProfileOptions } from "@/server/repositories/social-profiles";
import { listTags } from "@/server/repositories/tags";
import { sessionMediaStorage } from "@/server/services/media/storage";

import { PublishingFallback } from "./publishing-fallback";
import { PublishingTabs } from "./publishing-tabs";

export const metadata: Metadata = { title: "Publishing" };

const VIEWS = ["month", "week", "list"] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function one(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

/** Local calendar days ("yyyy-MM-dd") are handled as plain dates. */
const day = (d: Date) => format(d, "yyyy-MM-dd");

async function Content({ searchParams }: PageProps<"/app/publishing">) {
  const { workspace, role } = await requireWorkspacePage();
  const tz = workspace.timezone;
  const params = await searchParams;

  const view: CalendarView = (VIEWS as readonly string[]).includes(
    one(params.view),
  )
    ? (one(params.view) as CalendarView)
    : "month";
  const today = formatInTimeZone(new Date(), tz, "yyyy-MM-dd");
  const parsed = parseISO(one(params.date));
  const anchor = isValid(parsed) ? parsed : parseISO(today);

  const filters: CalendarFilters = {
    profile: UUID.test(one(params.profile)) ? one(params.profile) : "",
    group: UUID.test(one(params.group)) ? one(params.group) : "",
    tag: UUID.test(one(params.tag)) ? one(params.tag) : "",
    status: (CALENDAR_STATUSES as readonly string[]).includes(
      one(params.status),
    )
      ? (one(params.status) as CalendarStatus)
      : "",
  };

  // The visible days, in the workspace's time zone. Weeks start on Monday.
  let first: Date;
  let count: number;
  let title: string;
  let prev: Date;
  let next: Date;
  if (view === "week") {
    first = startOfWeek(anchor, { weekStartsOn: 1 });
    count = 7;
    title = `Week of ${format(first, "MMM d, yyyy")}`;
    prev = addWeeks(anchor, -1);
    next = addWeeks(anchor, 1);
  } else {
    const monthStart = startOfMonth(anchor);
    first =
      view === "month"
        ? startOfWeek(monthStart, { weekStartsOn: 1 })
        : monthStart;
    count =
      view === "month"
        ? 42
        : Math.round(
            (addMonths(monthStart, 1).getTime() - monthStart.getTime()) /
              86_400_000,
          );
    title = format(monthStart, "MMMM yyyy");
    prev = addMonths(anchor, -1);
    next = addMonths(anchor, 1);
  }
  const days = Array.from({ length: count }, (_, i) => day(addDays(first, i)));
  const from = fromZonedTime(`${days[0]}T00:00:00`, tz);
  const to = fromZonedTime(`${day(addDays(first, count))}T00:00:00`, tz);

  const repoFilter = {
    profileId: filters.profile || undefined,
    groupId: filters.group || undefined,
    tagId: filters.tag || undefined,
    statuses: filters.status ? [filters.status] : undefined,
  };
  const [deliveries, drafts, profiles, groups, tags] = await Promise.all([
    listCalendarDeliveries(workspace.id, { from, to }, repoFilter),
    view === "list"
      ? listUndatedDrafts(workspace.id, repoFilter)
      : Promise.resolve([]),
    listProfileOptions(workspace.id),
    listGroups(workspace.id),
    listTags(workspace.id),
  ]);

  // Thumbnails: signed URLs for the first file of each post, if it's an
  // image the browser can show.
  const thumbPaths = [...deliveries, ...drafts]
    .map((d) => ("publishingPost" in d ? d.publishingPost.media : d.media)[0])
    .filter(
      (m) =>
        m &&
        BROWSER_IMAGE_TYPES.has(m.mediaAsset.contentType as MediaContentType),
    )
    .map((m) => m!.mediaAsset.storagePath);
  const urls = await (
    await sessionMediaStorage()
  ).signedUrls([...new Set(thumbPaths)], 60 * 60);

  const items: CalendarItem[] = deliveries.map((d) => {
    const post = d.publishingPost;
    const media = post.media[0]?.mediaAsset;
    const override = post.networkTexts.find(
      (t) => t.network === d.profile.networkType,
    );
    return {
      id: d.id,
      postId: post.id,
      status: calendarStatus(post.isDraft, d.deliveryStatus),
      day: formatInTimeZone(d.scheduledTime, tz, "yyyy-MM-dd"),
      time: formatInTimeZone(d.scheduledTime, tz, "HH:mm"),
      profileName: d.profile.name,
      network: d.profile.networkType,
      networkLabel: NETWORK_LABELS[d.profile.networkType],
      text: (override?.text ?? post.text ?? "").slice(0, 280),
      thumbUrl: media ? (urls.get(media.storagePath) ?? null) : null,
      mediaType: media?.mediaType ?? null,
      mediaCount: post._count.media,
      error: d.errorMessage,
    };
  });

  const undated = drafts.map((p) => {
    const media = p.media[0]?.mediaAsset;
    return {
      postId: p.id,
      text: (p.text ?? "").slice(0, 280),
      profiles: p.profiles.map((x) => ({
        name: x.profile.name,
        network: x.profile.networkType,
      })),
      thumbUrl: media ? (urls.get(media.storagePath) ?? null) : null,
      mediaType: media?.mediaType ?? null,
      mediaCount: p._count.media,
      updated: formatInTimeZone(p.updatedAt, tz, "PP"),
    };
  });

  const query = (overrides: Record<string, string>) => {
    const q = new URLSearchParams();
    const all = {
      view,
      date: day(anchor),
      ...filters,
      ...overrides,
    } as Record<string, string>;
    for (const [k, v] of Object.entries(all)) if (v) q.set(k, v);
    return `/app/publishing?${q.toString()}`;
  };

  return (
    <PublishingCalendar
      view={view}
      title={title}
      days={days}
      month={format(startOfMonth(anchor), "yyyy-MM")}
      today={today}
      items={items}
      undated={undated}
      timeZone={tz}
      canEdit={can(role, "publishing.manage")}
      filters={filters}
      anchor={day(anchor)}
      links={{
        prev: query({ date: day(prev) }),
        next: query({ date: day(next) }),
        today: query({ date: today }),
        month: query({ view: "month" }),
        week: query({ view: "week" }),
        list: query({ view: "list" }),
      }}
      options={{
        profiles: profiles.map((p) => ({
          id: p.id,
          label: `${p.name} (${NETWORK_LABELS[p.networkType]})`,
        })),
        groups: groups.map((g) => ({ id: g.id, label: g.name })),
        tags: tags.map((t) => ({
          id: t.id,
          label: t.active ? t.text : `${t.text} (archived)`,
        })),
      }}
    />
  );
}

export default function PublishingPage(props: PageProps<"/app/publishing">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Publishing"
        description="Plan, schedule and publish posts to your social profiles."
      />
      <PublishingTabs current="calendar" />
      <Suspense fallback={<PublishingFallback />}>
        <Content {...props} />
      </Suspense>
    </div>
  );
}
