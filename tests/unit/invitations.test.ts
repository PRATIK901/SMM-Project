import { describe, expect, it } from "vitest";

import {
  invitationStatus,
  invitePath,
  sameEmail,
} from "@/lib/settings/invitations";
import {
  generateInvitationToken,
  hashInvitationToken,
  isWellFormedToken,
} from "@/server/invitations/token";

const now = new Date("2026-12-05T10:00:00Z");
const later = new Date("2026-12-12T10:00:00Z");

describe("invitationStatus", () => {
  it("is pending until it expires", () => {
    expect(
      invitationStatus(
        { expiresAt: later, acceptedAt: null, revokedAt: null },
        now,
      ),
    ).toBe("pending");
    expect(
      invitationStatus(
        { expiresAt: now, acceptedAt: null, revokedAt: null },
        now,
      ),
    ).toBe("expired");
  });

  it("accepted and revoked win over expiry", () => {
    expect(
      invitationStatus(
        { expiresAt: now, acceptedAt: now, revokedAt: null },
        later,
      ),
    ).toBe("accepted");
    expect(
      invitationStatus(
        { expiresAt: later, acceptedAt: null, revokedAt: now },
        now,
      ),
    ).toBe("revoked");
  });
});

describe("invitation tokens", () => {
  it("are 43-character base64url strings, and only their hash is stored", () => {
    const { token, hash } = generateInvitationToken();
    expect(isWellFormedToken(token)).toBe(true);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashInvitationToken(token));
    expect(hash).not.toContain(token);
  });

  it("are unique", () => {
    const tokens = new Set(
      Array.from({ length: 50 }, () => generateInvitationToken().token),
    );
    expect(tokens.size).toBe(50);
  });

  it("rejects malformed tokens before any lookup", () => {
    expect(isWellFormedToken("short")).toBe(false);
    expect(isWellFormedToken("a".repeat(42) + "/")).toBe(false);
  });

  it("builds the invite path", () => {
    expect(invitePath("abc_-1")).toBe("/invite/abc_-1");
  });
});

describe("sameEmail", () => {
  it("ignores case and surrounding spaces", () => {
    expect(sameEmail(" Ana@Example.com", "ana@example.com")).toBe(true);
    expect(sameEmail("ana@example.com", "ann@example.com")).toBe(false);
  });
});
