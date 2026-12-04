import "server-only";

import { connection } from "next/server";

import { createClient } from "@/lib/supabase/server";

/** The verified identity of the signed-in Supabase user. */
export interface AuthIdentity {
  authUserId: string;
  email: string;
  name: string | null;
  /** Sign-in provider from app_metadata, e.g. "email" or "google". */
  provider: string | null;
}

interface SupabaseUserLike {
  id?: string;
  sub?: string;
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
  app_metadata?: Record<string, unknown> | null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Normalises a Supabase user object or JWT claims. Returns null without an
 * id or email (we key our User row on both).
 */
export function toAuthIdentity(
  source: SupabaseUserLike | null | undefined,
): AuthIdentity | null {
  const authUserId = source?.id ?? source?.sub;
  const email = text(source?.email)?.toLowerCase();
  if (!authUserId || !email) return null;
  const meta = source?.user_metadata ?? {};
  return {
    authUserId,
    email,
    name: text(meta.full_name) ?? text(meta.name),
    provider: text(source?.app_metadata?.provider),
  };
}

/**
 * The signed-in user, verified with getClaims() (Supabase: use getClaims to
 * protect pages and user data; never trust getSession() on the server).
 */
export async function getAuthIdentity(): Promise<AuthIdentity | null> {
  // Auth must be checked per request, never prerendered or prefetched.
  // getClaims() reads the clock (token expiry), which Next.js only allows
  // after connection() when Cache Components / partial prefetching are on.
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims) return null;
  return toAuthIdentity(data.claims);
}
