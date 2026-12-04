import "server-only";

import { refresh } from "next/cache";
import type { z } from "zod";

import type { Permission } from "@/lib/auth/permissions";
import type { ActionResult } from "@/lib/action-result";
import type { WorkspaceContext } from "@/server/auth/access";
import { isAccessError } from "@/server/auth/errors";
import { requirePermission } from "@/server/auth/permissions";
import { UserError } from "@/server/user-error";

export { UserError };

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}

/**
 * The shape of every workspace Server Action:
 * 1. checks the permission on the server (role in the current workspace),
 * 2. validates the input with the same Zod schema the form uses,
 * 3. runs `fn`, turning UserError into a form error,
 * 4. refreshes the current page so it shows the change.
 */
export async function workspaceAction<S extends z.ZodType, T>(
  permission: Permission,
  schema: S,
  input: unknown,
  fn: (ctx: WorkspaceContext, data: z.output<S>) => Promise<T>,
): Promise<ActionResult<T>> {
  let ctx: WorkspaceContext;
  try {
    ctx = await requirePermission(permission);
  } catch (error) {
    if (isAccessError(error)) return { ok: false, error: error.message };
    throw error;
  }

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrors(parsed.error) };
  }

  try {
    const data = await fn(ctx, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    if (error instanceof UserError) {
      return error.field
        ? { ok: false, fieldErrors: { [error.field]: error.message } }
        : { ok: false, error: error.message };
    }
    throw error;
  }
}
