import { describe, expect, it } from "vitest";

import {
  assignableRoles,
  can,
  canAssignRole,
  canManageMember,
  type Permission,
  PERMISSIONS,
} from "@/lib/auth/permissions";
import { type Role, ROLES } from "@/lib/auth/roles";

/**
 * The role rules from the product spec, written out in full:
 * - VIEWER is read-only everywhere;
 * - MEMBER can do publishing, inbox and cases;
 * - ADMIN can also manage settings, except billing and deleting the workspace;
 * - OWNER can do everything (including the audit log and Settings > System).
 */
const EXPECTED: Record<Permission, Role[]> = {
  "workspace.view": ["OWNER", "ADMIN", "MEMBER", "VIEWER"],
  "publishing.manage": ["OWNER", "ADMIN", "MEMBER"],
  "inbox.manage": ["OWNER", "ADMIN", "MEMBER"],
  "cases.manage": ["OWNER", "ADMIN", "MEMBER"],
  "listening.manage": ["OWNER", "ADMIN", "MEMBER"],
  "settings.manage": ["OWNER", "ADMIN"],
  "members.manage": ["OWNER", "ADMIN"],
  "billing.manage": ["OWNER"],
  "workspace.delete": ["OWNER"],
  "auditLog.view": ["OWNER"],
  "system.manage": ["OWNER"],
};

describe("can(role, permission)", () => {
  it("covers every permission", () => {
    expect([...PERMISSIONS].sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  const cases = PERMISSIONS.flatMap((permission) =>
    ROLES.map(
      (role) =>
        [role, permission, EXPECTED[permission].includes(role)] as const,
    ),
  );
  it.each(cases)("%s / %s → %s", (role, permission, allowed) => {
    expect(can(role, permission)).toBe(allowed);
  });

  it("VIEWER can only view", () => {
    expect(PERMISSIONS.filter((p) => can("VIEWER", p))).toEqual([
      "workspace.view",
    ]);
  });

  it("OWNER can do everything", () => {
    expect(PERMISSIONS.every((p) => can("OWNER", p))).toBe(true);
  });

  it("ADMIN cannot manage billing or delete the workspace", () => {
    expect(can("ADMIN", "billing.manage")).toBe(false);
    expect(can("ADMIN", "workspace.delete")).toBe(false);
  });
});

describe("assigning roles", () => {
  it("only an OWNER can grant OWNER", () => {
    expect(assignableRoles("OWNER")).toEqual([
      "OWNER",
      "ADMIN",
      "MEMBER",
      "VIEWER",
    ]);
    expect(assignableRoles("ADMIN")).toEqual(["ADMIN", "MEMBER", "VIEWER"]);
    expect(canAssignRole("ADMIN", "OWNER")).toBe(false);
    expect(canAssignRole("OWNER", "OWNER")).toBe(true);
  });

  it("MEMBER and VIEWER cannot assign any role", () => {
    expect(assignableRoles("MEMBER")).toEqual([]);
    expect(assignableRoles("VIEWER")).toEqual([]);
    for (const role of ROLES) {
      expect(canAssignRole("MEMBER", role)).toBe(false);
    }
  });
});

describe("canManageMember(actor, member)", () => {
  it("only an OWNER can act on an OWNER", () => {
    expect(canManageMember("OWNER", "OWNER")).toBe(true);
    expect(canManageMember("ADMIN", "OWNER")).toBe(false);
  });

  it("ADMIN can manage admins, members and viewers", () => {
    for (const role of ["ADMIN", "MEMBER", "VIEWER"] as const) {
      expect(canManageMember("ADMIN", role)).toBe(true);
    }
  });

  it("MEMBER and VIEWER manage nobody", () => {
    for (const role of ROLES) {
      expect(canManageMember("MEMBER", role)).toBe(false);
      expect(canManageMember("VIEWER", role)).toBe(false);
    }
  });
});
