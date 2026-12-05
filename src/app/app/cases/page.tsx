import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/app/page-header";
import {
  CasePriorityBadge,
  CaseStatusBadge,
  CaseTypeLabel,
} from "@/components/cases/case-badges";
import { CaseFilters } from "@/components/cases/case-filters";
import { FormAlert } from "@/components/forms/form-alert";
import { NetworkBadge } from "@/components/publishing/network-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { caseFiltersSchema } from "@/lib/cases/filters";
import type { CaseListItem } from "@/lib/cases/types";
import { formatForUser } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { requireWorkspacePage } from "@/server/auth/responses";
import { countOpenCases } from "@/server/repositories/cases";
import { getCaseOptions, listCasesPage } from "@/server/services/cases/view";
import { UserError } from "@/server/user-error";

export const metadata: Metadata = { title: "Cases" };

type Params = Record<string, string>;

/** The search params as plain strings (first value of each). */
function plain(raw: Record<string, string | string[] | undefined>): Params {
  const out: Params = {};
  for (const [key, value] of Object.entries(raw)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (v) out[key] = v;
  }
  return out;
}

function href(params: Params) {
  const query = new URLSearchParams(params).toString();
  return query ? `/app/cases?${query}` : "/app/cases";
}

function withoutCursor(params: Params): Params {
  const rest = { ...params };
  delete rest.cursor;
  return rest;
}

/** A view is a preset filter; it's "current" when the URL is exactly it. */
function isView(params: Params, view: Params) {
  const keys = Object.keys(params).filter((k) => k !== "sort");
  return (
    keys.length === Object.keys(view).length &&
    keys.every((k) => params[k] === view[k])
  );
}

async function Content({ searchParams }: PageProps<"/app/cases">) {
  const { user, workspace } = await requireWorkspacePage();
  const timeZone = user.timezone ?? workspace.timezone;
  const params = plain(await searchParams);
  const [options, counts] = await Promise.all([
    getCaseOptions(workspace.id),
    countOpenCases(workspace.id, user.id),
  ]);

  const parsed = caseFiltersSchema.safeParse(params);
  let error: string | null = null;
  let page: Awaited<ReturnType<typeof listCasesPage>> | null = null;
  if (!parsed.success) {
    error = parsed.error.issues[0]?.message ?? "Invalid filters.";
  } else {
    try {
      page = await listCasesPage(workspace.id, parsed.data);
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      error = e.message;
    }
  }

  const views: { label: string; params: Params; count: number }[] = [
    { label: "All cases", params: {}, count: counts.all },
    { label: "My cases", params: { assignedTo: user.id }, count: counts.mine },
    ...options.queues.map((q) => ({
      label: q.name,
      params: { queueIds: q.id },
      count: counts.byQueue.get(q.id) ?? 0,
    })),
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[14rem_1fr]">
      <nav aria-label="Case views" className="flex flex-col gap-1">
        <p className="px-2 text-xs text-muted-foreground">Views (open cases)</p>
        {views.map((view, i) => {
          const current = isView(params, view.params);
          return (
            <Link
              key={i}
              href={href({
                ...view.params,
                ...(params.sort ? { sort: params.sort } : {}),
              })}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-muted",
                current && "bg-muted font-medium",
              )}
            >
              <span className="truncate">{view.label}</span>
              <span className="text-xs text-muted-foreground">
                {view.count}
              </span>
            </Link>
          );
        })}
        {options.queues.length === 0 ? (
          <p className="px-2 text-xs text-muted-foreground">
            Queues you add in Settings → Queues appear here.
          </p>
        ) : null}
      </nav>

      <div className="flex min-w-0 flex-col gap-3">
        <CaseFilters
          params={params}
          options={options}
          timeZone={timeZone}
          myUserId={user.id}
        />
        <FormAlert message={error} />
        {page ? (
          <CaseTable cases={page.data} timeZone={timeZone} myUserId={user.id} />
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {params.cursor ? (
            <Link
              href={href(withoutCursor(params))}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Back to the first page
            </Link>
          ) : null}
          {page?.paging ? (
            <Link
              href={href({ ...params, cursor: page.paging.nextCursor })}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Next page
            </Link>
          ) : page && page.data.length > 0 ? (
            <p className="text-sm text-muted-foreground">No more cases.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function CaseTable({
  cases,
  timeZone,
  myUserId,
}: {
  cases: CaseListItem[];
  timeZone: string;
  myUserId: string;
}) {
  if (cases.length === 0) {
    return (
      <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
        No cases match. Create cases from messages in the Inbox.
      </p>
    );
  }
  const time = (iso: string) => formatForUser(iso, timeZone, "PP p");
  return (
    <Table aria-label="Cases">
      <TableHeader>
        <TableRow>
          <TableHead>Case</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Queue</TableHead>
          <TableHead>Assigned to</TableHead>
          <TableHead>Created</TableHead>
          <TableHead>Updated</TableHead>
          <TableHead>Latest activity</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {cases.map((c) => (
          <TableRow key={c.id}>
            <TableCell className="max-w-96 align-top whitespace-normal">
              <div className="flex flex-col gap-1">
                <Link
                  href={`/app/cases/${c.id}`}
                  className="line-clamp-2 font-medium underline-offset-4 hover:underline"
                >
                  {c.title}
                </Link>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {c.network ? <NetworkBadge network={c.network} /> : null}
                  {c.from ? <span>{c.from}</span> : null}
                  <span>·</span>
                  <CaseTypeLabel type={c.type} />
                  <span>
                    · {c.messageCount}{" "}
                    {c.messageCount === 1 ? "message" : "messages"}
                    {c.commentCount > 0
                      ? ` · ${c.commentCount} ${c.commentCount === 1 ? "comment" : "comments"}`
                      : ""}
                  </span>
                </div>
                {c.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {c.tags.map((t) => (
                      <Badge key={t.id} variant="outline">
                        {t.text}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            </TableCell>
            <TableCell className="align-top">
              <div className="flex flex-wrap gap-1">
                <CaseStatusBadge status={c.status} />
                <CasePriorityBadge priority={c.priority} />
              </div>
            </TableCell>
            <TableCell className="align-top">{c.queue?.name ?? "—"}</TableCell>
            <TableCell className="align-top whitespace-normal">
              {c.assignees.length === 0
                ? "Unassigned"
                : c.assignees
                    .map((a) => (a.id === myUserId ? "You" : a.name))
                    .join(", ")}
            </TableCell>
            <TableCell className="align-top">
              <time dateTime={c.createdTime}>{time(c.createdTime)}</time>
            </TableCell>
            <TableCell className="align-top">
              <time dateTime={c.updatedTime}>{time(c.updatedTime)}</time>
            </TableCell>
            <TableCell className="align-top">
              <time dateTime={c.latestActivityTime}>
                {time(c.latestActivityTime)}
              </time>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default function CasesPage(props: PageProps<"/app/cases">) {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Cases"
        description="Conversations that need follow-up, with owners, status and history."
      />
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading cases…</p>
        }
      >
        <Content {...props} />
      </Suspense>
    </div>
  );
}
