"use client";

import { CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";

import { switchWorkspace } from "@/app/app/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface SwitcherWorkspace {
  id: string;
  name: string;
}

/**
 * Shows the current workspace. With more than one workspace it becomes a
 * menu to switch; the server re-checks membership on every switch.
 */
export function WorkspaceSwitcher({
  current,
  workspaces,
}: {
  current: SwitcherWorkspace;
  workspaces: SwitcherWorkspace[];
}) {
  const [pending, startTransition] = useTransition();

  if (workspaces.length < 2) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-sm font-medium" data-testid="current-workspace">
          {current.name}
        </span>
        <Link
          href="/onboarding?new=1"
          aria-label="Create another workspace"
          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
        >
          <PlusIcon aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            aria-label="Switch workspace"
          />
        }
      >
        <span data-testid="current-workspace">{current.name}</span>
        <ChevronsUpDownIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
          {workspaces.map((workspace) => (
            <DropdownMenuItem
              key={workspace.id}
              onClick={() => {
                if (workspace.id === current.id) return;
                startTransition(async () => {
                  await switchWorkspace(workspace.id);
                });
              }}
            >
              <span className="flex-1">{workspace.name}</span>
              {workspace.id === current.id ? (
                <CheckIcon aria-label="Current workspace" />
              ) : null}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/onboarding?new=1" />}>
          <PlusIcon aria-hidden="true" />
          New workspace
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
