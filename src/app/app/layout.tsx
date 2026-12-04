import Image from "next/image";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { SignOutButton } from "@/components/app/sign-out-button";
import { WorkspaceSwitcher } from "@/components/app/workspace-switcher";
import { APP_NAME, LOGO_PATH } from "@/config/brand";
import { requireWorkspacePage } from "@/server/auth/responses";

/** Reads the session, so it streams in behind a Suspense boundary. */
async function WorkspaceBar() {
  const { user, workspace, memberships } = await requireWorkspacePage();
  return (
    <div className="flex items-center gap-3">
      <WorkspaceSwitcher
        current={{ id: workspace.id, name: workspace.name }}
        workspaces={memberships.map((m) => ({
          id: m.workspace.id,
          name: m.workspace.name,
        }))}
      />
      <span className="hidden text-sm text-muted-foreground sm:inline">
        {user.email}
      </span>
      <SignOutButton />
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="flex h-14 items-center justify-between border-b px-4">
        <Link href="/app" className="flex items-center gap-2 font-semibold">
          <Image src={LOGO_PATH} alt="" width={24} height={24} />
          {APP_NAME}
        </Link>
        <Suspense
          fallback={
            <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
          }
        >
          <WorkspaceBar />
        </Suspense>
      </header>
      <main className="flex flex-1 flex-col p-6">{children}</main>
    </div>
  );
}
