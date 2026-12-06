import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { TopicForm } from "@/components/listening/topic-form";
import { requirePagePermission } from "@/server/auth/responses";
import { listGroups } from "@/server/repositories/groups";
import { findTopic } from "@/server/repositories/listening";

export const metadata: Metadata = { title: "Edit topic" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Content({ params }: PageProps<"/app/listening/[topicId]/edit">) {
  const { topicId } = await params;
  const ctx = await requirePagePermission("listening.manage");
  if (!ctx.allowed) {
    return (
      <NoAccess
        role={ctx.role}
        needs="Editing listening topics needs the Member role or higher."
      />
    );
  }
  if (!UUID.test(topicId)) notFound();
  const [topic, groups] = await Promise.all([
    findTopic(ctx.workspace.id, topicId),
    listGroups(ctx.workspace.id),
  ]);
  if (!topic) notFound();
  return (
    <TopicForm
      topicId={topic.id}
      groups={groups.map((g) => ({ value: g.id, label: g.name }))}
      defaultValues={{
        name: topic.name,
        topicType: topic.topicType,
        description: topic.description ?? "",
        groupId: topic.groupId,
        keywords: topic.keywords.join(", "),
        keywordMode: topic.keywordMode,
        excludeTerms: topic.excludeTerms.join(", "),
        networks: topic.networks,
        themeGroups: topic.themeGroups.map((g) => ({
          id: g.id,
          name: g.name,
          themes: g.themes.map((t) => ({
            id: t.id,
            name: t.name,
            keywords: t.keywords.join(", "),
          })),
        })),
      }}
    />
  );
}

export default function EditTopicPage(
  props: PageProps<"/app/listening/[topicId]/edit">,
) {
  return (
    <section aria-label="Edit topic" className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Changing the keywords, any/all, words to exclude or networks collects
        the topic&apos;s messages again. Changing themes re-sorts the messages
        already collected.
      </p>
      <Suspense
        fallback={<p className="text-sm text-muted-foreground">Loading…</p>}
      >
        <Content {...props} />
      </Suspense>
    </section>
  );
}
