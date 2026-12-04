import "server-only";

import { type Db, resolveDb } from "./db";

export async function createTrialSubscription(
  input: { workspaceId: string; planId: string; trialEndsAt: Date },
  db?: Db,
) {
  return resolveDb(db).subscription.create({
    data: {
      workspaceId: input.workspaceId,
      planId: input.planId,
      status: "TRIALING",
      trialEndsAt: input.trialEndsAt,
      currentPeriodEnd: input.trialEndsAt,
    },
    select: { id: true, status: true, trialEndsAt: true },
  });
}

export async function findSubscription(workspaceId: string, db?: Db) {
  return resolveDb(db).subscription.findUnique({
    where: { workspaceId },
    select: {
      status: true,
      trialEndsAt: true,
      currentPeriodEnd: true,
      plan: { select: { code: true, name: true } },
    },
  });
}
