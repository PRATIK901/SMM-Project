import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getPublicEnv } from "@/lib/env";

/**
 * Refreshes the Supabase auth session on every matched request and keeps the
 * browser and server cookies in sync. Called from `src/proxy.ts` (Next.js 16
 * renamed `middleware` to `proxy`). Follows Supabase's Next.js SSR guide.
 *
 * Route protection (redirecting signed-out users) is intentionally NOT done
 * yet — it is added together with the auth screens in a later part.
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const env = getPublicEnv();

  // Always create a new client per request.
  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
          // Cache headers stop CDNs from caching a response that sets a session.
          Object.entries(headers).forEach(([key, value]) =>
            supabaseResponse.headers.set(key, value),
          );
        },
      },
    },
  );

  // Do not run code between createServerClient and getClaims(): doing so can
  // cause users to be randomly signed out. getClaims() validates the JWT and
  // refreshes the session when needed.
  await supabase.auth.getClaims();

  // Must return supabaseResponse as-is so refreshed cookies reach the browser.
  return supabaseResponse;
}
