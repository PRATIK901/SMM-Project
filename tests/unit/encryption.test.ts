// @vitest-environment node
import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  decryptSecret,
  EncryptionKeyError,
  encryptSecret,
  parseEncryptionKey,
} from "@/server/crypto/encryption";

const key = randomBytes(32);
const ctx = "social_profile:1:access";

describe("AES-256-GCM secret encryption", () => {
  it("round-trips a value", () => {
    const encrypted = encryptSecret("token-abc", ctx, key);
    expect(encrypted).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(encrypted).not.toContain("token-abc");
    expect(decryptSecret(encrypted, ctx, key)).toBe("token-abc");
  });

  it("round-trips empty and unicode values", () => {
    for (const value of ["", "ключ 🔑 ü"]) {
      expect(decryptSecret(encryptSecret(value, ctx, key), ctx, key)).toBe(
        value,
      );
    }
  });

  it("uses a fresh IV every time", () => {
    const a = encryptSecret("same", ctx, key);
    const b = encryptSecret("same", ctx, key);
    expect(a).not.toBe(b);
    expect(a.split(".")[1]).not.toBe(b.split(".")[1]);
  });

  it("rejects a changed ciphertext", () => {
    const [v, iv, tag, data] = encryptSecret("token", ctx, key).split(".");
    const bytes = Buffer.from(data, "base64url");
    bytes[0] ^= 1;
    const tampered = [v, iv, tag, bytes.toString("base64url")].join(".");
    expect(() => decryptSecret(tampered, ctx, key)).toThrow();
  });

  it("rejects a changed auth tag", () => {
    const [v, iv, tag, data] = encryptSecret("token", ctx, key).split(".");
    const bytes = Buffer.from(tag, "base64url");
    bytes[0] ^= 1;
    expect(() =>
      decryptSecret(
        [v, iv, bytes.toString("base64url"), data].join("."),
        ctx,
        key,
      ),
    ).toThrow();
  });

  it("rejects the value under another context (copied to another row)", () => {
    const encrypted = encryptSecret("token", ctx, key);
    expect(() =>
      decryptSecret(encrypted, "social_profile:2:access", key),
    ).toThrow();
  });

  it("rejects the wrong key", () => {
    const encrypted = encryptSecret("token", ctx, key);
    expect(() => decryptSecret(encrypted, ctx, randomBytes(32))).toThrow();
  });

  it("rejects malformed values", () => {
    for (const value of ["", "v1.a.b", "v2.a.b.c", "v1.a.b.c.d", "plain"]) {
      expect(() => decryptSecret(value, ctx, key)).toThrow();
    }
  });
});

describe("ENCRYPTION_KEY parsing", () => {
  it("accepts 32 bytes of base64", () => {
    const base64 = randomBytes(32).toString("base64");
    expect(parseEncryptionKey(base64)).toHaveLength(32);
  });

  it("explains how to generate a missing key", () => {
    expect(() => parseEncryptionKey(undefined)).toThrow(EncryptionKeyError);
    expect(() => parseEncryptionKey("")).toThrow(/randomBytes\(32\)/);
  });

  it("rejects keys that aren't exactly 32 bytes", () => {
    for (const bad of [
      randomBytes(16).toString("base64"),
      randomBytes(33).toString("base64"),
      "not base64 at all!!",
    ]) {
      expect(() => parseEncryptionKey(bad)).toThrow(EncryptionKeyError);
    }
  });
});
