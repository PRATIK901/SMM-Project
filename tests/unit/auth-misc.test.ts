// @vitest-environment node
import { describe, expect, it } from "vitest";

import { authErrorMessage, GENERIC_AUTH_ERROR } from "@/lib/auth/errors";
import { randomSlugSuffix, slugify } from "@/lib/slug";
import { toAuthIdentity } from "@/server/auth/session";

describe("authErrorMessage", () => {
  it("maps known Supabase error codes", () => {
    expect(authErrorMessage({ code: "invalid_credentials" })).toBe(
      "Incorrect email or password.",
    );
  });
  it("never leaks unknown internal messages", () => {
    expect(authErrorMessage({ code: "unexpected", message: "db down" })).toBe(
      GENERIC_AUTH_ERROR,
    );
    expect(authErrorMessage(null)).toBe(GENERIC_AUTH_ERROR);
  });
});

describe("toAuthIdentity", () => {
  it("reads a Supabase user or JWT claims", () => {
    expect(
      toAuthIdentity({
        sub: "u1",
        email: "Ann@Mail.com",
        user_metadata: { full_name: " Ann Lee " },
        app_metadata: { provider: "google" },
      }),
    ).toEqual({
      authUserId: "u1",
      email: "ann@mail.com",
      name: "Ann Lee",
      provider: "google",
    });
  });
  it("needs an id and an email", () => {
    expect(toAuthIdentity({ id: "u1" })).toBeNull();
    expect(toAuthIdentity({ email: "a@b.co" })).toBeNull();
    expect(toAuthIdentity(null)).toBeNull();
  });
});

describe("slugify", () => {
  it.each([
    ["Acme Marketing", "acme-marketing"],
    ["  Café  Déjà Vu!! ", "cafe-deja-vu"],
    ["***", "workspace"],
  ])("%s -> %s", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });
  it("random suffix is lower-case alphanumeric", () => {
    expect(randomSlugSuffix()).toMatch(/^[a-z0-9]{6}$/);
  });
});
