"use client";

import { type ReactNode, useState } from "react";

import { FormAlert } from "@/components/forms/form-alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";

import { useAction } from "./use-action";

/**
 * A button that asks for confirmation, then runs a Server Action. Errors are
 * shown inside the dialog; it closes on success.
 */
export function ConfirmButton({
  label,
  triggerLabel,
  title,
  description,
  confirmLabel,
  success,
  action,
  destructive = true,
  variant = "ghost",
}: {
  /** Visible trigger text. */
  label: ReactNode;
  /** Accessible name of the trigger, e.g. "Delete tag Spring sale". */
  triggerLabel?: string;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  success: string;
  action: () => Promise<ActionResult<unknown>>;
  destructive?: boolean;
  variant?: "ghost" | "outline" | "destructive";
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useAction();

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <AlertDialogTrigger
        render={
          <Button variant={variant} size="sm" aria-label={triggerLabel} />
        }
      >
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <FormAlert message={error} />
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={destructive ? "destructive" : "default"}
            disabled={pending}
            onClick={() =>
              run(action, {
                success,
                onSuccess: () => setOpen(false),
                onError: (r) =>
                  setError(
                    r.error ??
                      Object.values(r.fieldErrors ?? {})[0] ??
                      "Something went wrong.",
                  ),
              })
            }
          >
            {pending ? "Working…" : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
