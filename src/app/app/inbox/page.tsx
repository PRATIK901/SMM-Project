import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/app/page-header";
import { Inbox } from "@/components/inbox/inbox";
import { can } from "@/lib/auth/permissions";
import { requireWorkspacePage } from "@/server/auth/responses";
import { listInboxFilterOptions } from "@/server/repositories/inbox";

export const metadata: Metadata = { title: "Inbox" };

async function Content({ searchParams }: PageProps<"/app/inbox">) {
  const { user, workspace, role } = await requireWorkspacePage();
  const options = await listInboxFilterOptions(workspace.id);
  const message = (await searchParams).message;
  return (
    <Inbox
      // Remount when the workspace changes so filters and live updates reset.
      key={workspace.id}
      workspaceId={workspace.id}
      timeZone={user.timezone ?? workspace.timezone}
      options={{
        groups: options.groups.map((g) => ({
          id: g.id,
          name: g.name,
          profileIds: g.profiles.map((p) => p.profileId),
        })),
        profiles: options.profiles.map((p) => ({
          id: p.id,
          name: p.name,
          network: p.networkType,
        })),
        tags: options.tags.map((t) => ({ id: t.id, text: t.text })),
        languages: options.languages,
        queues: options.queues,
      }}
      canAct={can(role, "inbox.manage")}
      canCase={can(role, "cases.manage")}
      initialMessageId={
        typeof message === "string" && /^[0-9a-f-]{36}$/.test(message)
          ? message
          : null
      }
    />
  );
}

export default function InboxPage(props: PageProps<"/app/inbox">) {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Inbox"
        description="Messages from all your social profiles in one place."
      />
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">Loading inbox…</p>
        }
      >
        <Content {...props} />
      </Suspense>
    </div>
  );
}
