import type { Metadata } from "next";
import { Suspense } from "react";

import { NoAccess } from "@/components/app/no-access";
import { GeneralSettingsForm } from "@/components/settings/general-settings-form";
import { requirePagePermission } from "@/server/auth/responses";

import { SettingsFallback } from "../settings-fallback";

export const metadata: Metadata = { title: "General settings" };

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
  return (
    <GeneralSettingsForm
      // Remount when another admin's change arrives with a refresh.
      key={`${workspace.name}|${workspace.timezone}`}
      defaults={{ name: workspace.name, timezone: workspace.timezone }}
    />
  );
}

export default function GeneralSettingsPage() {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <Content />
    </Suspense>
  );
}
