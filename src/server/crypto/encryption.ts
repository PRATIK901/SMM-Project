import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { getServerEnv } from "@/server/env";

/**
 * AES-256-GCM for secrets we must store and read back (OAuth tokens).
 *
 * Format: "v1.<iv>.<auth tag>.<ciphertext>", each part base64url. A fresh
 * 12-byte IV per value (the size NIST SP 800-38D recommends for GCM) and a
 * 16-byte tag. `context` is bound as additional authenticated data, e.g.
 * the profile id, so a value copied onto another row fails to decrypt.
 */
const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

export class EncryptionKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EncryptionKeyError";
  }
}

/** Decodes a base64 key and checks it is exactly 32 bytes. */
export function parseEncryptionKey(base64: string | undefined): Buffer {
  if (!base64) {
    throw new EncryptionKeyError(
      "ENCRYPTION_KEY is not set. Generate one with: node -e \"console.log(require('crypto').randomBytes(32).toString('base64'))\"",
    );
  }
  const key = Buffer.from(base64, "base64");
  if (key.length !== KEY_BYTES || key.toString("base64") !== base64.trim()) {
    throw new EncryptionKeyError(
      "ENCRYPTION_KEY must be 32 random bytes encoded as base64.",
    );
  }
  return key;
}

function defaultKey(): Buffer {
  return parseEncryptionKey(getServerEnv().ENCRYPTION_KEY);
}

export function encryptSecret(
  plaintext: string,
  context: string,
  key: Buffer = defaultKey(),
): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: TAG_BYTES,
  });
  cipher.setAAD(Buffer.from(context, "utf8"));
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv, tag, ciphertext]
    .map((part) =>
      typeof part === "string" ? part : part.toString("base64url"),
    )
    .join(".");
}

/** Throws if the value was changed, the context differs or the key is wrong. */
export function decryptSecret(
  encrypted: string,
  context: string,
  key: Buffer = defaultKey(),
): string {
  const [version, iv, tag, ciphertext, ...rest] = encrypted.split(".");
  if (
    version !== VERSION ||
    !iv ||
    !tag ||
    ciphertext === undefined ||
    rest.length > 0
  ) {
    throw new Error("Unrecognised encrypted value.");
  }
  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(iv, "base64url"),
    { authTagLength: TAG_BYTES },
  );
  decipher.setAAD(Buffer.from(context, "utf8"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
