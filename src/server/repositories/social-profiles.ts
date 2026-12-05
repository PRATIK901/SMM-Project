import "server-only";

import type { Network } from "@/generated/prisma/enums";

import { type Db, resolveDb } from "./db";

/** A workspace's social profiles (for pickers, e.g. group assignment). */
export async function listProfileOptions(workspaceId: string, db?: Db) {
  return resolveDb(db).socialProfile.findMany({
    where: { workspaceId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, networkType: true },
  });
}

export async function countProfiles(
  workspaceId: string,
  profileIds: string[],
  db?: Db,
): Promise<number> {
  if (profileIds.length === 0) return 0;
  return resolveDb(db).socialProfile.count({
    where: { workspaceId, id: { in: profileIds } },
  });
}

/** The Settings → Profiles table. Tokens are never selected. */
export async function listProfiles(workspaceId: string, db?: Db) {
  return resolveDb(db).socialProfile.findMany({
    where: { workspaceId },
    orderBy: [{ networkType: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      nativeName: true,
      networkType: true,
      providerKey: true,
      connectionStatus: true,
      lastSyncedAt: true,
      demoData: true,
      createdAt: true,
      groups: {
        select: { group: { select: { id: true, name: true } } },
        orderBy: { group: { name: "asc" } },
      },
    },
  });
}

/** One profile with what a provider call needs (encrypted tokens included). */
export async function findProfileForProvider(
  workspaceId: string,
  profileId: string,
  db?: Db,
) {
  return resolveDb(db).socialProfile.findFirst({
    where: { workspaceId, id: profileId },
    select: {
      id: true,
      workspaceId: true,
      name: true,
      nativeName: true,
      nativeId: true,
      networkType: true,
      providerKey: true,
      connectionStatus: true,
      accessTokenEncrypted: true,
      refreshTokenEncrypted: true,
      tokenExpiresAt: true,
      lastSyncedAt: true,
    },
  });
}

export type ProfileForProvider = NonNullable<
  Awaited<ReturnType<typeof findProfileForProvider>>
>;

/**
 * Locks the workspace row until the transaction ends, so two requests
 * adding profiles at once can't both pass the plan limit, and returns the
 * plan's profile limit (null = unlimited).
 */
export async function lockProfileLimit(
  workspaceId: string,
  db: Db,
): Promise<number | null> {
  const rows = await db.$queryRaw<{ maxProfiles: number | null }[]>`
    SELECT p."maxProfiles"
    FROM workspaces w
    JOIN plans p ON p.id = w."planId"
    WHERE w.id = ${workspaceId}::uuid
    FOR UPDATE OF w`;
  if (rows.length === 0) throw new Error("Workspace not found.");
  return rows[0].maxProfiles;
}

/** Profiles that count toward the plan limit: every one not disconnected. */
export async function countActiveProfiles(workspaceId: string, db?: Db) {
  return resolveDb(db).socialProfile.count({
    where: { workspaceId, connectionStatus: { not: "DISCONNECTED" } },
  });
}

export async function createProfile(
  workspaceId: string,
  input: {
    networkType: Network;
    name: string;
    nativeName: string | null;
    nativeId: string;
    providerKey: string;
    address?: string | null;
    storeCode?: string | null;
    accessTokenEncrypted?: string | null;
    refreshTokenEncrypted?: string | null;
    tokenExpiresAt?: Date | null;
    demoData?: boolean;
    groupIds?: string[];
  },
  db?: Db,
) {
  return resolveDb(db).socialProfile.create({
    data: {
      workspaceId,
      networkType: input.networkType,
      name: input.name,
      nativeName: input.nativeName,
      nativeId: input.nativeId,
      providerKey: input.providerKey,
      networkMetadataAddress: input.address ?? null,
      networkMetadataStoreCode: input.storeCode ?? null,
      accessTokenEncrypted: input.accessTokenEncrypted ?? null,
      refreshTokenEncrypted: input.refreshTokenEncrypted ?? null,
      tokenExpiresAt: input.tokenExpiresAt ?? null,
      demoData: input.demoData ?? false,
      groups: input.groupIds?.length
        ? {
            create: input.groupIds.map((groupId) => ({ groupId })),
          }
        : undefined,
    },
    select: { id: true, name: true, networkType: true },
  });
}

/** Status DISCONNECTED and stored tokens wiped; messages and metrics stay. */
export async function disconnectProfile(
  workspaceId: string,
  profileId: string,
  db?: Db,
): Promise<boolean> {
  const { count } = await resolveDb(db).socialProfile.updateMany({
    where: { workspaceId, id: profileId },
    data: {
      connectionStatus: "DISCONNECTED",
      accessTokenEncrypted: null,
      refreshTokenEncrypted: null,
      tokenExpiresAt: null,
    },
  });
  return count === 1;
}

/** Deletes the profile; its messages, metrics and deliveries go with it. */
export async function deleteProfile(
  workspaceId: string,
  profileId: string,
  db?: Db,
): Promise<boolean> {
  const { count } = await resolveDb(db).socialProfile.deleteMany({
    where: { workspaceId, id: profileId },
  });
  return count === 1;
}

export async function markProfileSynced(
  workspaceId: string,
  profileId: string,
  at: Date,
  db?: Db,
) {
  await resolveDb(db).socialProfile.updateMany({
    where: { workspaceId, id: profileId },
    data: { lastSyncedAt: at },
  });
}

/** The plan's profile limit (null = unlimited), without locking. */
export async function findProfileLimit(
  workspaceId: string,
  db?: Db,
): Promise<number | null> {
  const workspace = await resolveDb(db).workspace.findUnique({
    where: { id: workspaceId },
    select: { plan: { select: { maxProfiles: true } } },
  });
  return workspace?.plan.maxProfiles ?? null;
}

/** Creates several profiles (and their group links) in two statements. */
export async function createProfiles(
  workspaceId: string,
  inputs: {
    networkType: Network;
    name: string;
    nativeName: string | null;
    nativeId: string;
    providerKey: string;
    address?: string | null;
    storeCode?: string | null;
    demoData?: boolean;
  }[],
  groupIds: string[],
  db?: Db,
) {
  const client = resolveDb(db);
  const rows = inputs.map((input) => ({
    id: crypto.randomUUID(),
    workspaceId,
    networkType: input.networkType,
    name: input.name,
    nativeName: input.nativeName,
    nativeId: input.nativeId,
    providerKey: input.providerKey,
    networkMetadataAddress: input.address ?? null,
    networkMetadataStoreCode: input.storeCode ?? null,
    demoData: input.demoData ?? false,
  }));
  if (rows.length === 0) return [];
  await client.socialProfile.createMany({ data: rows });
  if (groupIds.length > 0) {
    await client.socialProfileGroup.createMany({
      data: rows.flatMap((row) =>
        groupIds.map((groupId) => ({
          workspaceId,
          profileId: row.id,
          groupId,
        })),
      ),
    });
  }
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    networkType: row.networkType,
    nativeId: row.nativeId,
  }));
}

/** New encrypted tokens after a refresh; the profile is CONNECTED again. */
export async function updateProfileCredentials(
  workspaceId: string,
  profileId: string,
  credentials: {
    accessTokenEncrypted: string;
    refreshTokenEncrypted: string | null;
    tokenExpiresAt: Date | null;
  },
  db?: Db,
) {
  const { count } = await resolveDb(db).socialProfile.updateMany({
    where: {
      workspaceId,
      id: profileId,
      connectionStatus: { not: "DISCONNECTED" },
    },
    data: { ...credentials, connectionStatus: "CONNECTED" },
  });
  return count === 1;
}

/** CONNECTED → NEEDS_REAUTH: the user must reconnect the profile. */
export async function markProfileNeedsReauth(
  workspaceId: string,
  profileId: string,
  db?: Db,
) {
  await resolveDb(db).socialProfile.updateMany({
    where: { workspaceId, id: profileId, connectionStatus: "CONNECTED" },
    data: { connectionStatus: "NEEDS_REAUTH" },
  });
}
