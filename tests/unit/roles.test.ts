import { describe, expect, it } from "vitest";

import { hasRole, isRole, type Role, ROLES } from "@/lib/auth/roles";

describe("hasRole", () => {
  // expected[role][minRole]
  const expected: Record<Role, Record<Role, boolean>> = {
    OWNER: { OWNER: true, ADMIN: true, MEMBER: true, VIEWER: true },
    ADMIN: { OWNER: false, ADMIN: true, MEMBER: true, VIEWER: true },
    MEMBER: { OWNER: false, ADMIN: false, MEMBER: true, VIEWER: true },
    VIEWER: { OWNER: false, ADMIN: false, MEMBER: false, VIEWER: true },
  };

  for (const role of ROLES) {
    for (const minRole of ROLES) {
      it(`${role} ${expected[role][minRole] ? "meets" : "does not meet"} ${minRole}`, () => {
        expect(hasRole(role, minRole)).toBe(expected[role][minRole]);
      });
    }
  }

  it("lists roles from most to least powerful", () => {
    expect(ROLES).toEqual(["OWNER", "ADMIN", "MEMBER", "VIEWER"]);
  });
});

describe("isRole", () => {
  it("accepts the four roles only", () => {
    for (const role of ROLES) expect(isRole(role)).toBe(true);
    for (const value of ["owner", "SUPERADMIN", "", null, undefined, 1]) {
      expect(isRole(value)).toBe(false);
    }
  });
});
