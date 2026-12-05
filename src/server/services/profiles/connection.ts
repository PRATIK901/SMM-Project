import "server-only";

import { randomUUID } from "node:crypto";

import { subDays } from "date-fns";

import type { Network } from "@/generated/prisma/enums";
import { NETWORK_LABELS } from "@/providers/networks";
import {
  DEMO_PROVIDER_KEY,
  demoProvider,
  getRealProvider,
} from "@/providers/registry";
import { getDb } from "@/server/db";
import {
  countActiveProfiles,
  createProfile,
  deleteProfile,
  disconnectProfile,
  findProfileForProvider,
  lockProfileLimit,
} from "@/server/repositories/social-profiles";
import { UserError } from "@/server/user-error";

import { type Actor, audit } from "../actor";
import { syncProfile } from "./sync";

export const DEMO_PROFILE_HISTORY_DAYS = 30;
const NOT_FOUND = "That profile no longer exists.";

export function profileLimitMessage(limit: number) {
  return `Your plan allows ${limit} connected profile${limit === 1 ? "" : "s"}. Disconnect or remove one, or upgrade your plan.`;
}

/**
 * Adds a demo profile for `network` (only for networks without a real
 * provider), within the plan's profile limit, then fills it with the last
 * 30 days of demo messages and metrics.
 */
export async function addDemoProfile(
  actor: Actor,
  input: { network: Network },
  now: Date = new Date(),
) {
  if (getRealProvider(input.network)) {
    throw new UserError(
      `${NETWORK_LABELS[input.network]} has a real connection; demo profiles aren't offered for it.`,
    );
  }
  const { profiles } = await demoProvider.completeConnect({
    network: input.network,
    code: randomUUID(),
    redirectUri: "",
  });
  const found = profiles[0];

  const profile = await getDb().$transaction(async (tx) => {
    const limit = await lockProfileLimit(actor.workspaceId, tx);
    if (
      limit !== null &&
      (await countActiveProfiles(actor.workspaceId, tx)) >= limit
    ) {
      throw new UserError(profileLimitMessage(limit));
    }
    const created = await createProfile(
      actor.workspaceId,
      {
        networkType: found.network,
        name: found.name,
        nativeName: found.nativeName,
        nativeId: found.nativeId,
        providerKey: DEMO_PROVIDER_KEY,
        address: found.address,
        storeCode: found.storeCode,
      },
      tx,
    );
    await audit(
      tx,
      actor,
      "profile.connected",
      { type: "social_profile", id: created.id },
      {
        name: created.name,
        network: created.networkType,
        provider: DEMO_PROVIDER_KEY,
      },
    );
    return created;
  });

  await syncProfile(actor.workspaceId, profile.id, {
    since: subDays(now, DEMO_PROFILE_HISTORY_DAYS),
    now,
  });
  return profile;
}

/** Status DISCONNECTED, tokens wiped, history kept. No longer counts toward the plan. */
export async function disconnectSocialProfile(
  actor: Actor,
  input: { id: string },
) {
  await getDb().$transaction(async (tx) => {
    const profile = await findProfileForProvider(
      actor.workspaceId,
      input.id,
      tx,
    );
    if (!profile) throw new UserError(NOT_FOUND);
    if (profile.connectionStatus === "DISCONNECTED") return;
    await disconnectProfile(actor.workspaceId, profile.id, tx);
    await audit(
      tx,
      actor,
      "profile.disconnected",
      { type: "social_profile", id: profile.id },
      {
        name: profile.name,
        network: profile.networkType,
      },
    );
  });
}

/** Deletes the profile and its messages, metrics and deliveries. */
export async function removeSocialProfile(actor: Actor, input: { id: string }) {
  await getDb().$transaction(async (tx) => {
    const profile = await findProfileForProvider(
      actor.workspaceId,
      input.id,
      tx,
    );
    if (!profile) throw new UserError(NOT_FOUND);
    await deleteProfile(actor.workspaceId, profile.id, tx);
    await audit(
      tx,
      actor,
      "profile.removed",
      { type: "social_profile", id: profile.id },
      {
        name: profile.name,
        network: profile.networkType,
      },
    );
  });
}

/** Fetches what's new since the last sync (or the last 30 days). */
export async function syncSocialProfile(
  actor: Actor,
  input: { id: string },
  now: Date = new Date(),
) {
  const profile = await findProfileForProvider(actor.workspaceId, input.id);
  if (!profile) throw new UserError(NOT_FOUND);
  if (profile.connectionStatus === "DISCONNECTED") {
    throw new UserError("Disconnected profiles can't be synced.");
  }
  const since = profile.lastSyncedAt ?? subDays(now, DEMO_PROFILE_HISTORY_DAYS);
  return syncProfile(actor.workspaceId, profile.id, { since, now });
}
