import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/app/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { can } from "@/lib/auth/permissions";
import { formatForUser } from "@/lib/dates";
import {
  LISTENING_NETWORK_LABELS,
  LISTENING_NETWORKS,
} from "@/lib/listening/fields";
import { formatMetricValue } from "@/lib/metrics/formulas";
import { cn } from "@/lib/utils";
import { requireWorkspacePage } from "@/server/auth/responses";
import { listeningHome } from "@/server/services/listening/view";

export const metadata: Metadata = { title: "Listening" };

async function Content() {
  const ctx = await requireWorkspacePage();
  const timeZone = ctx.user.timezone ?? ctx.workspace.timezone;
  const canManage = can(ctx.role, "listening.manage");
  const home = await listeningHome(ctx.workspace.id);
  return (
    <>
      <PageHeader
        title="Listening"
        description="Follow topics and themes across social networks and the web."
        actions={
          canManage ? (
            home.atLimit ? (
              <span className="text-sm text-muted-foreground">
                Topic limit reached
              </span>
            ) : (
              <Link href="/app/listening/new" className={buttonVariants()}>
                New topic
              </Link>
            )
          ) : null
        }
      />
      <p className="text-sm text-muted-foreground">
        {home.limit === null
          ? `${home.count} topic${home.count === 1 ? "" : "s"} (no limit on your plan).`
          : `${home.count} of ${home.limit} topics on your plan.`}{" "}
        Messages come from the demo listening source until a real one is
        connected.
      </p>
      {home.topics.length === 0 ? (
        <div className="rounded-lg border p-8 text-center">
          <p className="font-medium">No topics yet</p>
          <p className="text-sm text-muted-foreground">
            {canManage
              ? "Create a topic with the keywords to listen for, or load demo data from Home."
              : "Ask a member of your workspace to create one."}
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2" aria-label="Topics">
          {home.topics.map((t) => (
            <li key={t.id}>
              <Link
                href={`/app/listening/${t.id}`}
                className="flex h-full flex-col gap-2 rounded-lg border p-4 hover:bg-muted/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold">{t.name}</span>
                  <Badge variant="outline">{t.topicType}</Badge>
                </div>
                {t.description ? (
                  <p className="text-sm text-muted-foreground">
                    {t.description}
                  </p>
                ) : null}
                <p className="text-sm">
                  <span className="text-muted-foreground">
                    {t.keywordMode === "ALL" ? "All of: " : "Any of: "}
                  </span>
                  {t.keywords.join(", ")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {(t.networks.length > 0 ? t.networks : LISTENING_NETWORKS)
                    .map((n) => LISTENING_NETWORK_LABELS[n])
                    .join(", ")}
                </p>
                <p className={cn("mt-auto text-xs text-muted-foreground")}>
                  {formatMetricValue(t._count.messages)} messages ·{" "}
                  {t._count.themeGroups} theme group
                  {t._count.themeGroups === 1 ? "" : "s"} · Group:{" "}
                  {t.group.name}
                  {t.lastCollectedAt
                    ? ` · Collected ${formatForUser(t.lastCollectedAt, timeZone, "PP p")}`
                    : " · Not collected yet"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function ListeningPage() {
  return (
    <div className="flex flex-col gap-4">
      <Suspense
        fallback={<p className="text-sm text-muted-foreground">Loading…</p>}
      >
        <Content />
      </Suspense>
    </div>
  );
}
