import { formatDistanceStrict } from "date-fns";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { NetworkBadge } from "@/components/publishing/network-badge";
import { RetryJobButton } from "@/components/settings/retry-job-button";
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
import type { JobStatus, Network } from "@/generated/prisma/enums";
import { formatForUser } from "@/lib/dates";
import {
  JOB_STATUS_LABELS,
  JOB_STATUSES,
  JOB_TYPE_LABELS,
} from "@/lib/jobs/jobs";
import { cn } from "@/lib/utils";
import { requirePagePermission } from "@/server/auth/responses";
import { findDeliveriesForLabels } from "@/server/repositories/deliveries";
import {
  countJobsByStatus,
  findLastFinishedAt,
  listJobs,
} from "@/server/repositories/jobs";
import { listProfileOptions } from "@/server/repositories/social-profiles";

import { SettingsFallback } from "../settings-fallback";

export const metadata: Metadata = { title: "System" };

const PAGE_SIZE = 50;
const DAY_MS = 86_400_000;

const STATUS_VARIANT: Record<
  JobStatus,
  "default" | "secondary" | "outline" | "destructive"
> = {
  QUEUED: "outline",
  RUNNING: "secondary",
  SUCCEEDED: "secondary",
  FAILED: "destructive",
};

function idOf(payload: unknown, key: "profileId" | "deliveryId") {
  if (payload && typeof payload === "object" && key in payload) {
    const value = (payload as Record<string, unknown>)[key];
    return typeof value === "string" ? value : null;
  }
  return null;
}

function decodeCursor(value: unknown) {
  if (typeof value !== "string") return null;
  const [time, id] = value.split("_");
  const updatedAt = new Date(time ?? "");
  return id && !Number.isNaN(updatedAt.getTime()) ? { updatedAt, id } : null;
}

async function Content({ searchParams }: PageProps<"/app/settings/system">) {
  const { workspace, role, allowed } =
    await requirePagePermission("system.manage");
  if (!allowed) {
    return (
      <NoAccess role={role} needs="Only owners can see background jobs." />
    );
  }
  const params = await searchParams;
  const status = JOB_STATUSES.find((s) => s === params.status);
  const cursor = decodeCursor(params.before);
  const now = new Date();
  const tz = workspace.timezone;

  const [counts, lastFinished, rows, profiles] = await Promise.all([
    countJobsByStatus(workspace.id, new Date(now.getTime() - DAY_MS)),
    findLastFinishedAt(workspace.id),
    listJobs(workspace.id, { take: PAGE_SIZE + 1, status, before: cursor }),
    listProfileOptions(workspace.id),
  ]);
  const page = rows.slice(0, PAGE_SIZE);
  const last = page.at(-1);
  const deliveries = await findDeliveriesForLabels(
    workspace.id,
    page
      .map((job) => idOf(job.payload, "deliveryId"))
      .filter((id): id is string => id !== null),
  );
  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const deliveryById = new Map(deliveries.map((d) => [d.id, d]));

  const target = (
    payload: unknown,
  ): { network: Network; text: string } | null => {
    const delivery = deliveryById.get(idOf(payload, "deliveryId") ?? "");
    if (delivery) {
      return {
        network: delivery.profile.networkType,
        text: `${delivery.profile.name} · ${formatForUser(delivery.scheduledTime, tz, "PP p")}`,
      };
    }
    const profile = profileById.get(idOf(payload, "profileId") ?? "");
    return profile
      ? { network: profile.networkType, text: profile.name }
      : null;
  };

  const filterHref = (s?: JobStatus) =>
    s ? `/app/settings/system?status=${s}` : "/app/settings/system";

  return (
    <section className="flex flex-col gap-6" aria-labelledby="system-heading">
      <div>
        <h2 id="system-heading" className="text-lg font-semibold">
          System
        </h2>
        <p className="text-sm text-muted-foreground">
          Background work for this workspace: sending scheduled posts, syncing
          profiles, refreshing sign-ins and cleaning up. It runs every minute.
          Times are in {tz.replaceAll("_", " ")}.
        </p>
      </div>

      <dl
        className="grid grid-cols-2 gap-3 sm:grid-cols-5"
        aria-label="Jobs in the last 24 hours"
      >
        {JOB_STATUSES.map((s) => (
          <div key={s} className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">
              {JOB_STATUS_LABELS[s]} (24 h)
            </dt>
            <dd
              className={cn(
                "text-2xl font-semibold tabular-nums",
                s === "FAILED" && counts.FAILED > 0 && "text-destructive",
              )}
            >
              {counts[s]}
            </dd>
          </div>
        ))}
        <div className="col-span-2 rounded-lg border p-3 sm:col-span-1">
          <dt className="text-xs text-muted-foreground">Last job finished</dt>
          <dd className="text-sm font-medium">
            {lastFinished
              ? `${formatDistanceStrict(lastFinished, now)} ago`
              : "Never"}
          </dd>
        </div>
      </dl>
      {!lastFinished ? (
        <p className="text-sm text-muted-foreground">
          No job has finished yet. Scheduled posts go out only once the
          scheduler calls this app every minute (see the README,
          &quot;Background jobs&quot;).
        </p>
      ) : null}

      <nav aria-label="Filter jobs" className="flex flex-wrap gap-1">
        {[undefined, ...JOB_STATUSES].map((s) => (
          <Link
            key={s ?? "all"}
            href={filterHref(s)}
            aria-current={status === s ? "page" : undefined}
            className={buttonVariants({
              variant: status === s ? "secondary" : "ghost",
              size: "sm",
            })}
          >
            {s ? JOB_STATUS_LABELS[s] : "All"}
          </Link>
        ))}
      </nav>

      {page.length === 0 ? (
        <p className="text-sm text-muted-foreground">No jobs.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Job</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Attempts</TableHead>
              <TableHead>Updated</TableHead>
              <TableHead>Result</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {page.map((job) => {
              const about = target(job.payload);
              const label = JOB_TYPE_LABELS[job.type];
              return (
                <TableRow key={job.id}>
                  <TableCell>
                    <div className="font-medium">{label}</div>
                    {about ? (
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <NetworkBadge network={about.network} />
                        {about.text}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[job.status]}>
                      {JOB_STATUS_LABELS[job.status]}
                    </Badge>
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {job.attempts} of {job.maxAttempts}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatForUser(job.updatedAt, tz, "PP p")}
                    {job.status === "QUEUED" && job.runAfter > now ? (
                      <div className="text-xs text-muted-foreground">
                        Next try {formatForUser(job.runAfter, tz, "p")}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-sm text-sm whitespace-normal">
                    {job.lastError ? (
                      <span
                        className={cn(
                          job.status === "SUCCEEDED"
                            ? "text-muted-foreground"
                            : "text-destructive",
                        )}
                      >
                        {job.lastError}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {job.status === "FAILED" ? (
                      <RetryJobButton
                        jobId={job.id}
                        jobLabel={`${label}${about ? ` for ${about.text}` : ""}`}
                        publishes={job.type === "PUBLISH_DELIVERY"}
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <nav aria-label="Job pages" className="flex gap-2">
        {cursor ? (
          <Link
            href={filterHref(status)}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Newest
          </Link>
        ) : null}
        {rows.length > PAGE_SIZE && last ? (
          <Link
            href={`${filterHref(status)}${status ? "&" : "?"}before=${encodeURIComponent(`${last.updatedAt.toISOString()}_${last.id}`)}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Older jobs
          </Link>
        ) : null}
      </nav>
    </section>
  );
}

export default function SystemPage(props: PageProps<"/app/settings/system">) {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <Content {...props} />
    </Suspense>
  );
}
