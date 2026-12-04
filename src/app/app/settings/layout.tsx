import { type ReactNode, Suspense } from "react";

import { PageHeader } from "@/components/app/page-header";
import { requireWorkspacePage } from "@/server/auth/responses";

import { SettingsNav } from "./settings-nav";

async function Nav() {
  const { role } = await requireWorkspacePage();
  return <SettingsNav role={role} />;
}

/**
 * Settings frame. Each page checks its own permission on the server
 * (layouts do not protect the pages below them).
 */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Manage this workspace, its people and how work is organised."
      />
      <Suspense fallback={<div className="h-10 border-b" />}>
        <Nav />
      </Suspense>
      {children}
    </div>
  );
}
