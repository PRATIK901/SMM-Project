import type { Metadata } from "next";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { TeamsSettings } from "@/components/settings/teams-settings";
import { requirePagePermission } from "@/server/auth/responses";
import { listMembers } from "@/server/repositories/memberships";
import { listTeams } from "@/server/repositories/teams";

import { SettingsFallback } from "../settings-fallback";

export const metadata: Metadata = { title: "Teams" };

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
  const [teams, members] = await Promise.all([
    listTeams(workspace.id),
    listMembers(workspace.id),
  ]);
  return (
    <TeamsSettings
      teams={teams.map((t) => ({
        id: t.id,
        name: t.name,
        description: t.description,
        linkIds: t.members.map((m) => m.userId),
      }))}
      members={members.map((m) => ({
        value: m.userId,
        label: m.user.name ?? m.user.email,
        hint: m.user.name ? m.user.email : undefined,
      }))}
    />
  );
}

export default function TeamsSettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <Content />
    </Suspense>
  );
}
