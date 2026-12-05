import type { Metadata } from "next";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { GroupsSettings } from "@/components/settings/groups-settings";
import { NETWORK_LABELS } from "@/providers/networks";
import { requirePagePermission } from "@/server/auth/responses";
import { listGroups } from "@/server/repositories/groups";
import { listProfileOptions } from "@/server/repositories/social-profiles";

import { SettingsFallback } from "../settings-fallback";

export const metadata: Metadata = { title: "Groups" };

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
  const [groups, profiles] = await Promise.all([
    listGroups(workspace.id),
    listProfileOptions(workspace.id),
  ]);
  return (
    <GroupsSettings
      groups={groups.map((g) => ({
        id: g.id,
        name: g.name,
        profileIds: g.profiles.map((p) => p.profileId),
      }))}
      profiles={profiles.map((p) => ({
        value: p.id,
        label: p.name,
        hint: NETWORK_LABELS[p.networkType],
      }))}
    />
  );
}

export default function GroupsSettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <Content />
    </Suspense>
  );
}
