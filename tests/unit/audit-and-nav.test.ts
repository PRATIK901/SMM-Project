import { describe, expect, it } from "vitest";

import { AUDIT_ACTION_LABELS, auditActionLabel } from "@/lib/audit/actions";
import {
  decodeAuditCursor,
  encodeAuditCursor,
  formatAuditDetails,
} from "@/lib/audit/format";
import { can } from "@/lib/auth/permissions";
import { isActivePath, MAIN_NAV, SETTINGS_NAV } from "@/config/navigation";

describe("audit log formatting", () => {
  it("labels known actions and passes unknown ones through", () => {
    expect(auditActionLabel("tag.archived")).toBe("Archived a tag");
    expect(auditActionLabel("something.else")).toBe("something.else");
  });

  it("has a label for every settings change", () => {
    for (const area of [
      "group",
      "tag",
      "team",
      "queue",
      "member",
      "invitation",
    ]) {
      expect(
        Object.keys(AUDIT_ACTION_LABELS).some((a) => a.startsWith(`${area}.`)),
      ).toBe(true);
    }
  });

  it("formats metadata, including from → to changes", () => {
    expect(
      formatAuditDetails({
        name: { from: "Old", to: "New" },
        email: "a@example.com",
        groups: 2,
      }),
    ).toBe("name: Old → New · email: a@example.com · groups: 2");
    expect(formatAuditDetails(null)).toBe("");
  });

  it("round-trips the page cursor and rejects junk", () => {
    const row = {
      createdAt: new Date("2026-12-05T10:00:00.123Z"),
      id: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
    };
    expect(decodeAuditCursor(encodeAuditCursor(row))).toEqual(row);
    expect(decodeAuditCursor("nonsense")).toBeUndefined();
    expect(decodeAuditCursor("2026-12-05T10:00:00Z_1 OR 1=1")).toBeUndefined();
    expect(decodeAuditCursor(undefined)).toBeUndefined();
  });
});

describe("navigation", () => {
  it("has the sidebar sections in order", () => {
    expect(MAIN_NAV.map((i) => i.label)).toEqual([
      "Home",
      "Publishing",
      "Inbox",
      "Cases",
      "Reports",
      "Listening",
      "Media",
      "Settings",
    ]);
  });

  it("shows Settings to admins and owners only", () => {
    const visible = (role: "OWNER" | "ADMIN" | "MEMBER" | "VIEWER") =>
      MAIN_NAV.filter(
        (i) => !("permission" in i) || can(role, i.permission),
      ).map((i) => i.label);
    expect(visible("ADMIN")).toContain("Settings");
    expect(visible("MEMBER")).not.toContain("Settings");
    expect(visible("VIEWER")).not.toContain("Settings");
  });

  it("shows the audit log to owners only", () => {
    const audit = SETTINGS_NAV.find((i) => i.label === "Audit log");
    expect(audit && can("OWNER", audit.permission)).toBe(true);
    expect(audit && can("ADMIN", audit.permission)).toBe(false);
  });

  it("matches active paths", () => {
    expect(isActivePath("/app", "/app")).toBe(true);
    expect(isActivePath("/app/settings", "/app")).toBe(false);
    expect(isActivePath("/app/settings/tags", "/app/settings")).toBe(true);
    expect(isActivePath("/app/settingsx", "/app/settings")).toBe(false);
  });
});
