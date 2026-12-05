import type { Metadata } from "next";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import {
  type NetworkOption,
  type ProfileRow,
  ProfilesSettings,
} from "@/components/settings/profiles-settings";
import { formatForUser } from "@/lib/dates";
import { NETWORK_LABELS, NETWORKS } from "@/providers/networks";
import {
  capabilitiesFor,
  demoProvider,
  getRealProvider,
} from "@/providers/registry";
import { requirePagePermission } from "@/server/auth/responses";
import {
  countActiveProfiles,
  findProfileLimit,
  listProfiles,
} from "@/server/repositories/social-profiles";

import { SettingsFallback } from "../settings-fallback";

export const metadata: Metadata = { title: "Profiles" };

async function Content() {
  const { workspace, role, allowed } =
    await requirePagePermission("settings.manage");
  if (!allowed) {
    return (
      <NoAccess
        role={role}
        needs="Only admins and owners can manage social profiles."
      />
    );
  }
  const [profiles, active, limit] = await Promise.all([
    listProfiles(workspace.id),
    countActiveProfiles(workspace.id),
    findProfileLimit(workspace.id),
  ]);

  const rows: ProfileRow[] = profiles.map((p) => ({
    id: p.id,
    name: p.name,
    nativeName: p.nativeName,
    network: p.networkType,
    networkLabel: NETWORK_LABELS[p.networkType],
    status: p.connectionStatus,
    demo: p.providerKey === demoProvider.key,
    lastSynced: p.lastSyncedAt
      ? formatForUser(p.lastSyncedAt, workspace.timezone, "PP p")
      : null,
    groups: p.groups.map((g) => g.group.name),
    capabilities: capabilitiesFor(p.providerKey, p.networkType),
  }));

  const networks: NetworkOption[] = NETWORKS.map((network) => {
    const real = getRealProvider(network);
    return {
      network,
      label: NETWORK_LABELS[network],
      hasRealProvider: real !== null,
      capabilities: (real ?? demoProvider).capabilities(network),
    };
  });

  return (
    <ProfilesSettings
      profiles={rows}
      networks={networks}
      usage={{ active, limit }}
    />
  );
}

export default function ProfilesSettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <Content />
    </Suspense>
  );
}
