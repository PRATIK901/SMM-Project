import { z } from "zod";

/**
 * Environment variables that are safe to expose to the browser.
 *
 * Next.js inlines `NEXT_PUBLIC_*` variables at build time only when they are
 * referenced literally as `process.env.NEXT_PUBLIC_X`, so each one is listed
 * explicitly below instead of passing `process.env` as a whole.
 */
const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

function formatIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
}

/**
 * Validates `input` against the public env schema. Exported separately from
 * `getPublicEnv` so it can be unit tested without touching `process.env`.
 */
export function parsePublicEnv(input: Record<string, string | undefined>) {
  const result = publicEnvSchema.safeParse(input);
  if (!result.success) {
    throw new Error(
      `Invalid or missing public environment variables:\n${formatIssues(result.error)}\n` +
        "Copy .env.example to .env.local and fill in the values.",
    );
  }
  return result.data;
}

let cachedPublicEnv: PublicEnv | undefined;

/** Lazily validated so `next build` does not require secrets for static pages. */
export function getPublicEnv(): PublicEnv {
  cachedPublicEnv ??= parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  return cachedPublicEnv;
}
