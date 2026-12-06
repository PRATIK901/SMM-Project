import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageHeader } from "@/components/app/page-header";
import { DeleteTopicButton } from "@/components/listening/delete-topic-button";
import { TopicTabs } from "@/components/listening/topic-tabs";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { can } from "@/lib/auth/permissions";
import { formatForUser } from "@/lib/dates";
import {
  LISTENING_NETWORK_LABELS,
  LISTENING_NETWORKS,
} from "@/lib/listening/fields";
import { requireWorkspacePage } from "@/server/auth/responses";

import { getTopic } from "./scope";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Header({ params }: { params: Promise<{ topicId: string }> }) {
  const { topicId } = await params;
  if (!UUID.test(topicId)) notFound();
  const ctx = await requireWorkspacePage();
  const topic = await getTopic(ctx.workspace.id, topicId);
  if (!topic) notFound();
  const timeZone = ctx.user.timezone ?? ctx.workspace.timezone;
  const canManage = can(ctx.role, "listening.manage");
  const networks =
    topic.networks.length > 0 ? topic.networks : LISTENING_NETWORKS;
  return (
    <div className="flex flex-col gap-3">
      <Link
        href="/app/listening"
        className="text-sm text-muted-foreground hover:underline"
      >
        ← All topics
      </Link>
      <PageHeader
        title={topic.name}
        description={topic.description ?? undefined}
        actions={
          canManage ? (
            <>
              <Link
                href={`/app/listening/${topic.id}/edit`}
                className={buttonVariants({ variant: "outline" })}
              >
                Edit topic
              </Link>
              <DeleteTopicButton id={topic.id} name={topic.name} />
            </>
          ) : null
        }
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="outline">{topic.topicType}</Badge>
        <span className="text-muted-foreground">Group: {topic.group.name}</span>
        <span className="text-muted-foreground">·</span>
        <span>
          {topic.keywordMode === "ALL" ? "All of " : "Any of "}
          <strong>{topic.keywords.join(", ")}</strong>
        </span>
        {topic.excludeTerms.length > 0 ? (
          <span className="text-muted-foreground">
            · excluding {topic.excludeTerms.join(", ")}
          </span>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {networks.map((n) => LISTENING_NETWORK_LABELS[n]).join(", ")}
        {topic.themeGroups.length > 0
          ? ` · Themes: ${topic.themeGroups
              .map(
                (g) => `${g.name} (${g.themes.map((t) => t.name).join(", ")})`,
              )
              .join("; ")}`
          : ""}
        {topic.availabilityTime
          ? ` · Data from ${formatForUser(topic.availabilityTime, timeZone, "PP")}`
          : ""}
        {topic.lastCollectedAt
          ? ` · Last collected ${formatForUser(topic.lastCollectedAt, timeZone, "PP p")}`
          : " · Not collected yet"}
      </p>
      <TopicTabs topicId={topic.id} />
    </div>
  );
}

export default function TopicLayout({
  children,
  params,
}: LayoutProps<"/app/listening/[topicId]">) {
  return (
    <div className="flex flex-col gap-4">
      <Suspense fallback={<div className="h-24" />}>
        <Header params={params} />
      </Suspense>
      {children}
    </div>
  );
}
