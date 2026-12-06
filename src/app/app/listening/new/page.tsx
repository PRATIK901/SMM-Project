import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { PageHeader } from "@/components/app/page-header";
import { TopicForm } from "@/components/listening/topic-form";
import { LISTENING_NETWORKS } from "@/lib/listening/fields";
import { requirePagePermission } from "@/server/auth/responses";
import { listGroups } from "@/server/repositories/groups";
import { listeningHome } from "@/server/services/listening/view";
import { topicLimitMessage } from "@/server/services/listening/topics";

export const metadata: Metadata = { title: "New topic" };

async function Content() {
  const ctx = await requirePagePermission("listening.manage");
  if (!ctx.allowed) {
    return (
      <NoAccess
        role={ctx.role}
        needs="Creating listening topics needs the Member role or higher."
      />
    );
  }
  const [groups, home] = await Promise.all([
    listGroups(ctx.workspace.id),
    listeningHome(ctx.workspace.id),
  ]);
  if (home.atLimit && home.limit !== null) {
    return (
      <p role="status" className="rounded-lg border p-6 text-sm">
        {topicLimitMessage(home.limit)}{" "}
        <Link href="/app/listening" className="underline">
          Back to topics
        </Link>
      </p>
    );
  }
  if (groups.length === 0) {
    return (
      <p role="status" className="rounded-lg border p-6 text-sm">
        A topic belongs to a group, and this workspace has none yet. An admin
        can add one in Settings → Groups.
      </p>
    );
  }
  return (
    <TopicForm
      groups={groups.map((g) => ({ value: g.id, label: g.name }))}
      defaultValues={{
        name: "",
        topicType: "BRAND_HEALTH",
        description: "",
        groupId: groups[0]!.id,
        keywords: "",
        keywordMode: "ANY",
        excludeTerms: "",
        networks: [...LISTENING_NETWORKS],
        themeGroups: [],
      }}
    />
  );
}

export default function NewTopicPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="New topic"
        description="Choose the words to listen for and how to sort what's found."
      />
      <Suspense
        fallback={<p className="text-sm text-muted-foreground">Loading…</p>}
      >
        <Content />
      </Suspense>
    </div>
  );
}
