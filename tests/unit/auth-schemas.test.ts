import { describe, expect, it } from "vitest";

import {
  createWorkspaceSchema,
  fieldErrorsFrom,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
} from "@/lib/auth/schemas";

describe("auth form schemas", () => {
  it("normalises email to trimmed lower case", () => {
    const parsed = loginSchema.parse({
      email: "  Ann@Mail.COM ",
      password: "x",
    });
    expect(parsed.email).toBe("ann@mail.com");
  });

  it("reports each invalid sign-up field", () => {
    const result = signupSchema.safeParse({
      name: " ",
      email: "nope",
      password: "short",
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(Object.keys(fieldErrorsFrom(result.error)).sort()).toEqual([
      "email",
      "name",
      "password",
    ]);
  });

  it("requires matching passwords on reset", () => {
    const result = resetPasswordSchema.safeParse({
      password: "long-enough-1",
      confirmPassword: "different-1",
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldErrorsFrom(result.error)).toEqual({
      confirmPassword: "Passwords do not match.",
    });
  });

  it("validates workspace name and IANA time zone", () => {
    expect(
      createWorkspaceSchema.safeParse({
        name: "Acme",
        timezone: "Asia/Kolkata",
      }).success,
    ).toBe(true);
    expect(
      createWorkspaceSchema.safeParse({
        name: "Acme",
        timezone: "Mars/Olympus",
      }).success,
    ).toBe(false);
    expect(
      createWorkspaceSchema.safeParse({ name: "A", timezone: "UTC" }).success,
    ).toBe(false);
  });
});
