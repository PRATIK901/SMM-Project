import "server-only";

import { headers } from "next/headers";

/**
 * The site origin ("https://app.example.com") of the current request, used to
 * build links Supabase sends users back to. Behind a proxy, uses the
 * x-forwarded-* headers (as in Supabase's callback example).
 * Supabase only redirects to URLs in its Redirect URLs allow list.
 */
export async function getRequestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) throw new Error("Cannot determine the request host.");
  const proto =
    h.get("x-forwarded-proto") ??
    (host.startsWith("localhost") || host.startsWith("127.0.0.1")
      ? "http"
      : "https");
  return `${proto}://${host}`;
}
