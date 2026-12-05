import "server-only";

import { z } from "zod";

/**
 * Server-only environment variables. Importing this file from a Client
 * Component fails the build (via the `server-only` package), so secrets can
 * never be bundled for the browser.
 */
const serverEnvSchema = z.object({
  /** Pooled connection (Supabase Supavisor, transaction mode). Used by the app at runtime. */
  DATABASE_URL: z.string().min(1),
  /**
   * 32-byte key, base64, for encrypting stored OAuth tokens (AES-256-GCM).
   * Optional until a real network provider stores tokens; checked by
   * src/server/crypto/encryption.ts when it is used.
   */
  ENCRYPTION_KEY: z.string().min(1).optional(),
  /**
   * Private Supabase Storage bucket for the media library, one per
   * environment (e.g. media-development, media-production). Created with its
   * policies by `npm run storage:setup`.
   */
  SUPABASE_STORAGE_BUCKET: z
    .string()
    .regex(
      /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/,
      "Use 3-63 lowercase letters, digits and hyphens.",
    ),
  // DIRECT_URL is intentionally absent: only the Prisma CLI reads it
  // (prisma7.config.ts), so the running app must not require it.
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedServerEnv: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  if (cachedServerEnv) return cachedServerEnv;
  const result = serverEnvSchema.safeParse(process.env);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `Invalid or missing server environment variables:\n${issues}\n` +
        "Copy .env.example to .env.local and fill in the values.",
    );
  }
  cachedServerEnv = result.data;
  return cachedServerEnv;
}
