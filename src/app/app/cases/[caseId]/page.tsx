import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import {
  CasePriorityBadge,
  CaseStatusBadge,
  CaseTypeLabel,
} from "@/components/cases/case-badges";
import { CaseComposer } from "@/components/cases/case-composer";
import { CaseFields, CaseTags } from "@/components/cases/case-fields";
import { AuthorAvatar } from "@/components/inbox/author-avatar";
import { MessageMedia } from "@/components/inbox/message-media";
import { NetworkBadge } from "@/components/publishing/network-badge";
import { Badge } from "@/components/ui/badge";
import type {
  CaseDetailDto,
  CaseTimelineEntry,
  CaseTimelineMessage,
} from "@/lib/cases/types";
import { formatForUser } from "@/lib/dates";
import { NETWORK_LABELS, POST_TYPES } from "@/providers/networks";
import { requireWorkspacePage } from "@/server/auth/responses";
import { actorFrom } from "@/server/services/actor";
import { getCaseDetail } from "@/server/services/cases/view";

export const metadata: Metadata = { title: "Case" };

const UUID = /^[0-9a-f-]{36}$/;

async function Content({ params }: PageProps<"/app/cases/[caseId]">) {
  const { caseId } = await params;
  if (!UUID.test(caseId)) notFound();
  const ctx = await requireWorkspacePage();
  const timeZone = ctx.user.timezone ?? ctx.workspace.timezone;
  const result = await getCaseDetail(actorFrom(ctx), caseId);
  if (!result) notFound();
  const { detail, options } = result;
  const time = (iso: string) => formatForUser(iso, timeZone, "PP p");

  const replyTargets = detail.timeline
    .filter(
      (e): e is CaseTimelineMessage =>
        e.kind === "message" && e.replyUnavailable === null,
    )
    .reverse()
    .map((m) => ({
      id: m.id,
      label: `${m.fromName ?? m.fromScreenName ?? "Unknown"} · ${time(m.at)} · ${(m.text ?? m.title ?? "").slice(0, 60)}`,
    }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Link
          href="/app/cases"
          className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" aria-hidden="true" />
          All cases
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {detail.title}
        </h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <CaseStatusBadge status={detail.status} />
          <CasePriorityBadge priority={detail.priority} />
          <span>
            <CaseTypeLabel type={detail.type} />
          </span>
          {detail.queue ? <span>· {detail.queue.name}</span> : null}
          {detail.group ? <span>· {detail.group.name}</span> : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <section aria-label="Timeline" className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">Timeline</h2>
            <ol className="flex flex-col gap-3">
              {detail.timeline.map((entry) => (
                <li key={`${entry.kind}-${entry.id}`}>
                  <TimelineEntry entry={entry} time={time} />
                </li>
              ))}
            </ol>
          </section>
          <CaseComposer
            caseId={detail.id}
            canComment={detail.canManage}
            replyTargets={detail.canReply ? replyTargets : []}
          />
        </div>

        <aside className="flex flex-col gap-6">
          <CaseFields detail={detail} options={options} />
          <CaseTags detail={detail} options={options} timeZone={timeZone} />
          <CaseTimes detail={detail} time={time} />
        </aside>
      </div>
    </div>
  );
}

/** The doc's time and people fields. */
function CaseTimes({
  detail,
  time,
}: {
  detail: CaseDetailDto;
  time: (iso: string) => string;
}) {
  const rows: [string, string][] = [
    [
      "Created",
      `${time(detail.createdTime)}${detail.createdBy ? ` by ${detail.createdBy.name}` : ""}`,
    ],
    ["Updated", time(detail.updatedTime)],
    ["Latest activity", time(detail.latestActivityTime)],
    [
      "Last closed",
      detail.lastClosedTime ? time(detail.lastClosedTime) : "Never",
    ],
    [
      "Assigned by",
      detail.assignedBy === "rule"
        ? "Queue round-robin"
        : (detail.assignedBy?.name ?? "—"),
    ],
  ];
  return (
    <section aria-label="Case details" className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">Details</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        “Updated” changes with status, assignees, queue, type, priority and
        tags. “Latest activity” also counts new messages and comments.
      </p>
    </section>
  );
}

function TimelineEntry({
  entry,
  time,
}: {
  entry: CaseTimelineEntry;
  time: (iso: string) => string;
}) {
  if (entry.kind === "event") {
    return (
      <p className="flex flex-wrap gap-x-1.5 border-l-2 pl-3 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">
          {entry.byRule
            ? "Automatic"
            : (entry.actor?.name ?? "A former member")}
        </span>
        <span>{entry.summary}</span>
        <time dateTime={entry.at}>· {time(entry.at)}</time>
      </p>
    );
  }
  if (entry.kind === "comment") {
    return (
      <article
        aria-label={`Comment by ${entry.author?.name ?? "a former member"}`}
        className="rounded-lg border border-dashed bg-muted/40 p-3"
      >
        <header className="mb-1 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">
            {entry.author?.name ?? "A former member"}
          </span>
          <Badge variant="secondary">Internal comment</Badge>
          <time dateTime={entry.at} className="text-muted-foreground">
            {time(entry.at)}
          </time>
        </header>
        <p className="text-sm whitespace-pre-wrap">{entry.body}</p>
      </article>
    );
  }
  const author = entry.fromName ?? entry.fromScreenName ?? "Unknown sender";
  const sent = entry.direction === "SENT";
  return (
    <article
      aria-label={`${sent ? "Sent" : "Received"} message from ${author}`}
      className={
        sent
          ? "ml-8 rounded-lg border bg-muted/30 p-3"
          : "rounded-lg border p-3"
      }
    >
      <header className="mb-1 flex flex-wrap items-center gap-2 text-sm">
        <AuthorAvatar name={author} picture={entry.fromProfilePicture} />
        <span className="font-medium">{author}</span>
        {entry.fromScreenName && entry.fromName ? (
          <span className="text-muted-foreground">@{entry.fromScreenName}</span>
        ) : null}
        <Badge variant="outline">{sent ? "Sent" : "Received"}</Badge>
        {entry.isAnchor ? (
          <Badge variant="secondary">First message</Badge>
        ) : null}
      </header>
      <p className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <NetworkBadge network={entry.network} />
        <span>{POST_TYPES[entry.postType].description}</span>
        <span>· {entry.profileName}</span>
        <time dateTime={entry.at}>· {time(entry.at)}</time>
        {entry.sentByName ? <span>· sent by {entry.sentByName}</span> : null}
      </p>
      {entry.title ? <p className="font-medium">{entry.title}</p> : null}
      {entry.text ? (
        <p className="text-sm whitespace-pre-wrap">{entry.text}</p>
      ) : null}
      <MessageMedia
        media={entry.visualMedia}
        isDirectMessage={POST_TYPES[entry.postType].kind === "DM"}
      />
      <div className="mt-2 flex flex-wrap gap-3 text-sm">
        <Link
          href={`/app/inbox?message=${entry.id}`}
          className="underline-offset-4 hover:underline"
        >
          Open in Inbox
        </Link>
        {entry.permaLink ? (
          <a
            href={entry.permaLink}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 underline-offset-4 hover:underline"
          >
            View on {NETWORK_LABELS[entry.network]}
            <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
      </div>
    </article>
  );
}

export default function CasePage(props: PageProps<"/app/cases/[caseId]">) {
  return (
    <Suspense
      fallback={<p className="text-sm text-muted-foreground">Loading case…</p>}
    >
      <Content {...props} />
    </Suspense>
  );
}
