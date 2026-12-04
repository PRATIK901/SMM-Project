/**
 * Workspace-scoped repositories against the LIVE database (npm run test:db).
 * Creates two users with one workspace each through the real onboarding
 * service, checks that neither can read the other's data, then deletes
 * everything it created.
 */
import { randomUUID } from "node:crypto";

import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

config({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/server/db");
const { listAuditLogs, recordAuditLog } =
  await import("@/server/repositories/audit-logs");
const { findMembership, listMembershipsForUser } =
  await import("@/server/repositories/memberships");
const { findSubscription } =
  await import("@/server/repositories/subscriptions");
const { upsertUserFromAuth } = await import("@/server/repositories/users");
const { createWorkspaceForUser } = await import("@/server/services/onboarding");

type User = Awaited<ReturnType<typeof upsertUserFromAuth>>["user"];
type Workspace = Awaited<ReturnType<typeof createWorkspaceForUser>>;

let userA: User;
let userB: User;
let workspaceA: Workspace;
let workspaceB: Workspace;
const now = new Date("2026-12-04T10:00:00Z");

async function createUser(label: string) {
  const { user, created } = await upsertUserFromAuth({
    authUserId: randomUUID(),
    email: `repo-test-${label}-${randomUUID()}@test.invalid`,
    name: `Repo test ${label}`,
  });
  expect(created).toBe(true);
  return user;
}

beforeAll(async () => {
  userA = await createUser("a");
  userB = await createUser("b");
  workspaceA = await createWorkspaceForUser(
    userA,
    { name: "Repo test A", timezone: "Asia/Kolkata" },
    now,
  );
  workspaceB = await createWorkspaceForUser(
    userB,
    { name: "Repo test B", timezone: "UTC" },
    now,
  );
});

afterAll(async () => {
  const db = getDb();
  const userIds = [userA?.id, userB?.id].filter(Boolean) as string[];
  const workspaceIds = [workspaceA?.id, workspaceB?.id].filter(
    Boolean,
  ) as string[];
  await db.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
  await db.workspace.deleteMany({ where: { id: { in: workspaceIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.$disconnect();
});

describe("onboarding creates a complete workspace", () => {
  it("makes the creator OWNER", async () => {
    const membership = await findMembership(workspaceA.id, userA.id);
    expect(membership?.role).toBe("OWNER");
    expect(membership?.workspace.timezone).toBe("Asia/Kolkata");
  });

  it("starts a 14-day TRIALING subscription on the default plan", async () => {
    const subscription = await findSubscription(workspaceA.id);
    expect(subscription?.status).toBe("TRIALING");
    expect(subscription?.plan.code).toBe("FREE");
    expect(subscription?.trialEndsAt?.toISOString()).toBe(
      "2026-12-18T10:00:00.000Z",
    );
  });

  it("writes workspace.created to that workspace's audit log", async () => {
    const logs = await listAuditLogs(workspaceA.id);
    expect(logs.map((l) => l.action)).toEqual(["workspace.created"]);
    expect(logs[0].actorId).toBe(userA.id);
  });
});

describe("repositories cannot cross workspaces", () => {
  it("a user has no membership in another workspace", async () => {
    expect(await findMembership(workspaceA.id, userB.id)).toBeNull();
    expect(await findMembership(workspaceB.id, userA.id)).toBeNull();
  });

  it("listing memberships returns only the user's own workspaces", async () => {
    const forB = await listMembershipsForUser(userB.id);
    expect(forB.map((m) => m.workspaceId)).toEqual([workspaceB.id]);
  });

  it("a workspace's audit log never shows another workspace's entries", async () => {
    const logsB = await listAuditLogs(workspaceB.id);
    expect(logsB.every((l) => l.actorId === userB.id)).toBe(true);
    expect(logsB.map((l) => l.entityId)).not.toContain(workspaceA.id);
  });

  it("account-level (no workspace) entries never appear in a workspace log", async () => {
    const entry = await recordAuditLog({
      workspaceId: null,
      actorId: userA.id,
      action: "auth.sign_in",
      entityType: "user",
      entityId: userA.id,
    });
    const logsA = await listAuditLogs(workspaceA.id);
    expect(logsA.map((l) => l.id)).not.toContain(entry.id);
  });

  it("subscriptions are read per workspace", async () => {
    const subA = await findSubscription(workspaceA.id);
    const subB = await findSubscription(workspaceB.id);
    expect(subA).not.toBeNull();
    expect(subB).not.toBeNull();
    const db = getDb();
    const rows = await db.subscription.findMany({
      where: { workspaceId: { in: [workspaceA.id, workspaceB.id] } },
      select: { workspaceId: true },
    });
    expect(rows).toHaveLength(2);
  });
});
