"use client";

import { useTransition } from "react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/action-result";

interface RunOptions<T> {
  /** Toast shown on success. */
  success?: string;
  onSuccess?: (data: T) => void;
  /** Handle the error yourself (e.g. show it in a form); default: a toast. */
  onError?: (result: Extract<ActionResult<T>, { ok: false }>) => void;
}

/** Runs a Server Action in a transition and reports the result. */
export function useAction() {
  const [pending, startTransition] = useTransition();

  function run<T>(
    action: () => Promise<ActionResult<T>>,
    options: RunOptions<T> = {},
  ) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        if (options.success) toast.success(options.success);
        options.onSuccess?.(result.data);
      } else if (options.onError) {
        options.onError(result);
      } else {
        toast.error(
          result.error ??
            Object.values(result.fieldErrors ?? {})[0] ??
            "Something went wrong.",
        );
      }
    });
  }

  return { pending, run };
}
