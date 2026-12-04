import type { Metadata } from "next";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { TagsSettings } from "@/components/settings/tags-settings";
import { requirePagePermission } from "@/server/auth/responses";
import { listGroups } from "@/server/repositories/groups";
import { listTags } from "@/server/repositories/tags";

import { SettingsFallback } from "../settings-fallback";

export const metadata: Metadata = { title: "Tags" };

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
  const [tags, groups] = await Promise.all([
    listTags(workspace.id),
    listGroups(workspace.id),
  ]);
  return (
    <TagsSettings
      tags={tags.map((t) => ({
        id: t.id,
        text: t.text,
        type: t.type,
        active: t.active,
        anyGroup: t.anyGroup,
        groupIds: t.groups.map((g) => g.groupId),
      }))}
      groups={groups.map((g) => ({ value: g.id, label: g.name }))}
    />
  );
}

export default function TagsSettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <Content />
    </Suspense>
  );
}
