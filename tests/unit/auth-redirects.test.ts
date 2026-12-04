import { describe, expect, it } from "vitest";

import {
  isProtectedPath,
  loginUrlWithNext,
  safeNextPath,
} from "@/lib/auth/redirects";

describe("safeNextPath", () => {
  it.each([
    ["/app", "/app"],
    ["/app/posts?tab=drafts#top", "/app/posts?tab=drafts#top"],
    ["/onboarding?new=1", "/onboarding?new=1"],
  ])("keeps the relative path %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    "",
    "app",
    "//evil.com",
    "/\\evil.com",
    "https://evil.com/app",
    "javascript:alert(1)",
    "/\u0000evil",
  ])("falls back for unsafe value %s", (input) => {
    expect(safeNextPath(input)).toBe("/app");
    expect(safeNextPath(input, "/onboarding")).toBe("/onboarding");
  });
});

describe("loginUrlWithNext", () => {
  it("adds the return URL", () => {
    expect(loginUrlWithNext("/app/posts?x=1")).toBe(
      "/login?next=%2Fapp%2Fposts%3Fx%3D1",
    );
  });
  it("omits it for the default destination", () => {
    expect(loginUrlWithNext("/app")).toBe("/login");
  });
});

describe("isProtectedPath", () => {
  it.each(["/app", "/app/settings", "/onboarding", "/onboarding/step"])(
    "protects %s",
    (p) => expect(isProtectedPath(p)).toBe(true),
  );
  it.each([
    "/",
    "/login",
    "/signup",
    "/apple",
    "/auth/callback",
    "/application",
  ])("leaves %s public", (p) => expect(isProtectedPath(p)).toBe(false));
});
