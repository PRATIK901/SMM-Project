import { describe, expect, it } from "vitest";

import {
  inviteSchema,
  linkedSetFormSchema,
  queueSchema,
  tagSchema,
  teamSchema,
  updateTagSchema,
  workspaceGeneralSchema,
} from "@/lib/settings/schemas";

const GROUP = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";

describe("tagSchema (reference doc: text, type, any_group, groups, active)", () => {
  it("accepts a tag available in any group and drops chosen groups", () => {
    const parsed = tagSchema.parse({
      text: "  Spring sale ",
      type: "CAMPAIGN",
      anyGroup: true,
      groupIds: [GROUP],
    });
    expect(parsed).toEqual({
      text: "Spring sale",
      type: "CAMPAIGN",
      anyGroup: true,
      groupIds: [],
    });
  });

  it("needs a group when not available in any group", () => {
    const result = tagSchema.safeParse({
      text: "Support",
      type: "LABEL",
      anyGroup: false,
      groupIds: [],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["groupIds"]);
  });

  it("only allows LABEL and CAMPAIGN", () => {
    expect(
      tagSchema.safeParse({
        text: "x",
        type: "OTHER",
        anyGroup: true,
        groupIds: [],
      }).success,
    ).toBe(false);
  });

  it("update requires a valid id and keeps the same rules", () => {
    expect(
      updateTagSchema.safeParse({
        id: "nope",
        text: "x",
        type: "LABEL",
        anyGroup: true,
        groupIds: [],
      }).success,
    ).toBe(false);
    const parsed = updateTagSchema.parse({
      id: GROUP,
      text: "x",
      type: "LABEL",
      anyGroup: false,
      groupIds: [GROUP],
    });
    expect(parsed.groupIds).toEqual([GROUP]);
  });
});

describe("inviteSchema", () => {
  it("normalises the email and requires a known role", () => {
    expect(
      inviteSchema.parse({ email: " Ana@Example.COM ", role: "ADMIN" }),
    ).toEqual({ email: "ana@example.com", role: "ADMIN" });
    expect(
      inviteSchema.safeParse({ email: "ana@example.com", role: "SUPER" })
        .success,
    ).toBe(false);
    expect(
      inviteSchema.safeParse({ email: "not-an-email", role: "MEMBER" }).success,
    ).toBe(false);
  });
});

describe("teams and queues", () => {
  it("turn an empty description into null", () => {
    expect(
      teamSchema.parse({ name: "Support", description: "  ", memberIds: [] })
        .description,
    ).toBeNull();
    expect(
      queueSchema.parse({ name: "Pricing", description: "", teamIds: [] })
        .description,
    ).toBeNull();
  });

  it("reject non-uuid links", () => {
    expect(
      teamSchema.safeParse({ name: "S", description: "", memberIds: ["x"] })
        .success,
    ).toBe(false);
  });

  it("the client form uses the same name and description limits", () => {
    const long = "x".repeat(81);
    expect(
      linkedSetFormSchema.safeParse({ name: long, description: "", links: [] })
        .success,
    ).toBe(false);
    expect(
      teamSchema.safeParse({ name: long, description: "", memberIds: [] })
        .success,
    ).toBe(false);
  });
});

describe("workspaceGeneralSchema", () => {
  it("validates the time zone", () => {
    expect(
      workspaceGeneralSchema.safeParse({ name: "Acme", timezone: "Mars/Base" })
        .success,
    ).toBe(false);
    expect(
      workspaceGeneralSchema.safeParse({
        name: "Acme",
        timezone: "Asia/Kolkata",
      }).success,
    ).toBe(true);
  });
});
