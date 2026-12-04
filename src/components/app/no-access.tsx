import { LockIcon } from "lucide-react";

import { ROLE_LABELS, type Role } from "@/lib/auth/roles";

/** Shown when the user's role does not allow the page (checked on the server). */
export function NoAccess({ role, needs }: { role: Role; needs: string }) {
  return (
    <div
      className="flex flex-col items-center gap-2 rounded-xl border p-10 text-center"
      role="status"
    >
      <LockIcon aria-hidden="true" className="size-8 text-muted-foreground" />
      <h2 className="font-medium">You don&apos;t have access to this page</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        {needs} Your role in this workspace is {ROLE_LABELS[role]}. Ask an owner
        if you need access.
      </p>
    </div>
  );
}
