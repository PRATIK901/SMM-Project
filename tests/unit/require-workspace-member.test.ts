// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Role } from "@/lib/auth/roles";

const mocks = vi.hoisted(() => ({
  identity: null as null | { authUserId: string; email: string },
  memberships: [] as Array<{
    workspaceId: string;
    role: Role;
    workspace: { id: string; name: string; slug: string; timezone: string };
  }>,
  cookie: null as string | null,
}));

vi.mock("@/server/auth/session", () => ({
  getAuthIdentity: async () => mocks.identity,
}));
vi.mock("@/server/services/account", () => ({
  getOrCreateUser: async () => ({
    id: "user-1",
    authUserId: "auth-1",
    email: "a@b.co",
    name: null,
    timezone: null,
  }),
}));
vi.mock("@/server/repositories/memberships", () => ({
  listMembershipsForUser: async () => mocks.memberships,
}));
vi.mock("@/server/auth/workspace-cookie", () => ({
  readWorkspaceCookie: async () => mocks.cookie,
}));

const { pickCurrentMembership, requireWorkspaceMember } =
  await import("@/server/auth/access");

function membership(id: string, role: Role) {
  return {
    workspaceId: id,
    role,
    workspace: { id, name: `WS ${id}`, slug: id, timezone: "UTC" },
  };
}

beforeEach(() => {
  mocks.identity = { authUserId: "auth-1", email: "a@b.co" };
  mocks.memberships = [membership("w1", "OWNER"), membership("w2", "VIEWER")];
  mocks.cookie = null;
});

describe("requireWorkspaceMember", () => {
  it("rejects a signed-out request", async () => {
    mocks.identity = null;
    await expect(requireWorkspaceMember()).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
      status: 401,
    });
  });

  it("rejects a user with no workspace", async () => {
    mocks.memberships = [];
    await expect(requireWorkspaceMember()).rejects.toMatchObject({
      code: "NO_WORKSPACE",
    });
  });

  it("uses the first workspace when no cookie is set", async () => {
    const ctx = await requireWorkspaceMember("OWNER");
    expect(ctx.workspace.id).toBe("w1");
    expect(ctx.role).toBe("OWNER");
    expect(ctx.memberships).toHaveLength(2);
  });

  it("uses the workspace from the cookie and checks the role there", async () => {
    mocks.cookie = "w2";
    await expect(requireWorkspaceMember("VIEWER")).resolves.toMatchObject({
      workspace: { id: "w2" },
      role: "VIEWER",
    });
    await expect(requireWorkspaceMember("MEMBER")).rejects.toMatchObject({
      code: "FORBIDDEN",
      status: 403,
    });
  });

  it("ignores a cookie naming a workspace the user is not a member of", async () => {
    mocks.cookie = "someone-elses-workspace";
    const ctx = await requireWorkspaceMember();
    expect(ctx.workspace.id).toBe("w1");
  });
});

describe("pickCurrentMembership", () => {
  it("returns null when there are no memberships", () => {
    expect(pickCurrentMembership([], "w1")).toBeNull();
  });
});
