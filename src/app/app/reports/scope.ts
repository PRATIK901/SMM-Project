import "server-only";

import type { FilterOption } from "@/components/inbox/filter-menu";
import { reportParamsSchema } from "@/lib/analytics/reports";
import { AnalyticsRequestError } from "@/lib/analytics/request";
import { NETWORK_LABELS } from "@/providers/networks";
import { requireWorkspacePage } from "@/server/auth/responses";
import { findAnalyticsProfiles } from "@/server/repositories/analytics";
import {
  type ReportScope,
  reportScope,
} from "@/server/services/analytics/reports";

export type Params = Record<string, string>;

/** The search params as plain strings (first value of each). */
export function plain(raw: Record<string, string | string[] | undefined>) {
  const out: Params = {};
  for (const [key, value] of Object.entries(raw)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (v) out[key] = v;
  }
  return out;
}

/**
 * The signed-in member's workspace, the chosen profiles and period, and
 * the profile choices for the filter bar. `error` explains bad filters.
 */
export async function loadReportScope(
  raw: Record<string, string | string[] | undefined>,
) {
  const ctx = await requireWorkspacePage();
  const params = plain(raw);
  const all = await findAnalyticsProfiles(ctx.workspace.id);
  const profileOptions: FilterOption[] = all.map((p) => ({
    value: p.id,
    label: p.name,
    group: NETWORK_LABELS[p.network],
  }));
  const timeZone = ctx.user.timezone ?? ctx.workspace.timezone;
  const parsed = reportParamsSchema.safeParse(params);
  let scope: ReportScope | null = null;
  let error: string | null = null;
  if (!parsed.success) {
    error = parsed.error.issues[0]?.message ?? "Invalid filters.";
  } else {
    try {
      scope = await reportScope(ctx.workspace.id, parsed.data, new Date());
    } catch (e) {
      if (!(e instanceof AnalyticsRequestError)) throw e;
      error = e.message;
    }
  }
  return { ctx, params, profileOptions, scope, error, timeZone };
}
