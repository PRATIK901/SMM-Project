"use client";

import { useTransition } from "react";

import { signOut } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";

/** Logs out and comes back to the invitation on the login page. */
export function SwitchAccountButton({ returnTo }: { returnTo: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      className="w-full"
      disabled={pending}
      onClick={() => startTransition(() => signOut(returnTo))}
    >
      Log out and switch account
    </Button>
  );
}
