import { cookies } from "next/headers";
import { type ReactNode, Suspense } from "react";

import { AppSidebar } from "@/components/app/app-sidebar";
import { TopBar } from "@/components/app/top-bar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { requireWorkspacePage } from "@/server/auth/responses";

/** shadcn's sidebar remembers open/collapsed in this cookie. */
const SIDEBAR_COOKIE = "sidebar_state";

/** Reads the session and cookies, so it streams in behind Suspense. */
async function AppShell({ children }: { children: ReactNode }) {
  const { user, workspace, role, memberships } = await requireWorkspacePage();
  const defaultOpen = (await cookies()).get(SIDEBAR_COOKIE)?.value !== "false";

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar role={role} />
      <SidebarInset>
        <TopBar
          user={{ name: user.name, email: user.email }}
          role={role}
          current={{ id: workspace.id, name: workspace.name }}
          workspaces={memberships.map((m) => ({
            id: m.workspace.id,
            name: m.workspace.name,
          }))}
        />
        <div className="flex flex-1 flex-col p-4 md:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

function ShellFallback() {
  return (
    <div className="flex flex-1">
      <div className="hidden w-64 border-r bg-sidebar md:block" />
      <div className="flex flex-1 flex-col">
        <div className="h-14 border-b" />
      </div>
    </div>
  );
}

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
