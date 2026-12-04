import "server-only";

import { addDays } from "date-fns";

import { DEFAULT_PLAN_CODE, TRIAL_DAYS } from "@/config/plans";
import type { CreateWorkspaceInput } from "@/lib/auth/schemas";
import { randomSlugSuffix, slugify } from "@/lib/slug";
import { getDb } from "@/server/db";
import { recordAuditLog } from "@/server/repositories/audit-logs";
import { createMembership } from "@/server/repositories/memberships";
import { findPlanByCode } from "@/server/repositories/plans";
import { createTrialSubscription } from "@/server/repositories/subscriptions";
import type { AppUser } from "@/server/repositories/users";
import { createWorkspace, isSlugTaken } from "@/server/repositories/workspaces";

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name, 32);
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = `${base}-${randomSlugSuffix()}`;
    if (!(await isSlugTaken(slug))) return slug;
  }
  throw new Error("Could not generate a unique workspace slug.");
}

/**
 * Creates a workspace for `user`: the workspace, the user's OWNER membership,
 * a TRIAL_DAYS-day TRIALING subscription on the default plan, and an
 * audit-log entry, all in one transaction.
 *
 * Invitations arrive in Part 4: an invited user will join the inviting
 * workspace instead of calling this.
 */
export async function createWorkspaceForUser(
  user: AppUser,
  input: CreateWorkspaceInput,
  now: Date = new Date(),
) {
  const plan = await findPlanByCode(DEFAULT_PLAN_CODE);
  if (!plan) {
    throw new Error(
      `Default plan "${DEFAULT_PLAN_CODE}" not found. Run npm run db:seed.`,
    );
  }
  const slug = await uniqueSlug(input.name);
  const trialEndsAt = addDays(now, TRIAL_DAYS);

  return getDb().$transaction(async (tx) => {
    const workspace = await createWorkspace(
      { name: input.name, slug, timezone: input.timezone, planId: plan.id },
      tx,
    );
    await createMembership(
      { workspaceId: workspace.id, userId: user.id, role: "OWNER" },
      tx,
    );
    await createTrialSubscription(
      { workspaceId: workspace.id, planId: plan.id, trialEndsAt },
      tx,
    );
    await recordAuditLog(
      {
        workspaceId: workspace.id,
        actorId: user.id,
        action: "workspace.created",
        entityType: "workspace",
        entityId: workspace.id,
        metadata: {
          name: workspace.name,
          timezone: workspace.timezone,
          plan: plan.code,
          trialEndsAt: trialEndsAt.toISOString(),
        },
      },
      tx,
    );
    return workspace;
  });
}
