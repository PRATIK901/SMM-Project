import type { Metadata } from "next";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { QueuesSettings } from "@/components/settings/queues-settings";
import { requirePagePermission } from "@/server/auth/responses";
import { listQueues } from "@/server/repositories/queues";
import { listTeams } from "@/server/repositories/teams";

import { SettingsFallback } from "../settings-fallback";

export const metadata: Metadata = { title: "Queues" };

async function Content() {
  const { workspace, role, allowed } =
    await requirePagePermission("settings.manage");
  if (!allowed) {
    return (
      <NoAccess
        role={role}
        needs="Only admins and owners can change settings."
      />
    );
  }
  const [queues, teams] = await Promise.all([
    listQueues(workspace.id),
    listTeams(workspace.id),
  ]);
  return (
    <QueuesSettings
      queues={queues.map((q) => ({
        id: q.id,
        name: q.name,
        description: q.description,
        linkIds: q.teams.map((t) => t.teamId),
        flag: q.autoAssign,
      }))}
      teams={teams.map((t) => ({ value: t.id, label: t.name }))}
    />
  );
}

export default function QueuesSettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <Content />
    </Suspense>
  );
}
