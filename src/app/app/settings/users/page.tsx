import type { Metadata } from "next";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { UsersSettings } from "@/components/settings/users-settings";
import { formatForUser } from "@/lib/dates";
import { requirePagePermission } from "@/server/auth/responses";
import { listPendingInvitations } from "@/server/repositories/invitations";
import { listMembers } from "@/server/repositories/memberships";

import { SettingsFallback } from "../settings-fallback";

export const metadata: Metadata = { title: "Users" };

async function Content() {
  const { user, workspace, role, allowed } =
    await requirePagePermission("members.manage");
  if (!allowed) {
    return (
      <NoAccess role={role} needs="Only admins and owners can manage users." />
    );
  }

  const [members, invitations] = await Promise.all([
    listMembers(workspace.id),
    listPendingInvitations(workspace.id, new Date()),
  ]);
  const tz = workspace.timezone;

  return (
    <UsersSettings
      actorRole={role}
      actorUserId={user.id}
      members={members.map((m) => ({
        userId: m.userId,
        name: m.user.name,
        email: m.user.email,
        role: m.role,
        joined: formatForUser(m.createdAt, tz, "PP"),
      }))}
      invitations={invitations.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        expires: formatForUser(i.expiresAt, tz, "PPp"),
        invitedBy: i.invitedBy?.name ?? i.invitedBy?.email ?? null,
      }))}
    />
  );
}

export default function UsersSettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <Content />
    </Suspense>
  );
}
