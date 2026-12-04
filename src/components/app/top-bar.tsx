import { BellIcon, SearchIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { Role } from "@/lib/auth/roles";

import { UserMenu } from "./user-menu";
import {
  type SwitcherWorkspace,
  WorkspaceSwitcher,
} from "./workspace-switcher";

export function TopBar({
  user,
  role,
  current,
  workspaces,
}: {
  user: { name: string | null; email: string };
  role: Role;
  current: SwitcherWorkspace;
  workspaces: SwitcherWorkspace[];
}) {
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 md:px-4">
      <SidebarTrigger />
      <Separator orientation="vertical" className="mx-1 h-5" />
      <WorkspaceSwitcher current={current} workspaces={workspaces} />

      {/* Search: placeholder until search is built. */}
      <div className="relative ml-auto hidden w-full max-w-xs md:block">
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label="Search (coming soon)"
          placeholder="Search (coming soon)"
          className="pl-8"
          disabled
        />
      </div>

      <div className="ml-auto flex items-center gap-1 md:ml-2">
        {/* Notifications: placeholder until notifications are built. */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="icon" aria-label="Notifications" />
            }
          >
            <BellIcon aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64 p-4 text-sm">
            <p className="font-medium">No notifications</p>
            <p className="text-muted-foreground">You&apos;re all caught up.</p>
          </DropdownMenuContent>
        </DropdownMenu>
        <UserMenu name={user.name} email={user.email} role={role} />
      </div>
    </header>
  );
}
