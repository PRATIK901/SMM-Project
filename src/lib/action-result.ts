/** What a workspace Server Action returns to the form that called it. */
export type ActionResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error?: string; fieldErrors?: Record<string, string> };
