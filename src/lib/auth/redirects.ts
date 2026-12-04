/** Routes and return-URL handling shared by the proxy, pages and actions. */

export const LOGIN_PATH = "/login";
export const ONBOARDING_PATH = "/onboarding";
export const APP_HOME_PATH = "/app";

/** Query parameter that carries the page to return to after logging in. */
export const NEXT_PARAM = "next";

/** Paths that require a signed-in user (checked optimistically in the proxy). */
export function isProtectedPath(pathname: string): boolean {
  return [APP_HOME_PATH, ONBOARDING_PATH].some(
    (base) => pathname === base || pathname.startsWith(`${base}/`),
  );
}

/**
 * Returns `next` only if it is a same-site relative path ("/app/x?y=1"),
 * otherwise `fallback`. Blocks open redirects such as "//evil.com",
 * "/\\evil.com" or "https://evil.com".
 */
export function safeNextPath(
  next: string | null | undefined,
  fallback: string = APP_HOME_PATH,
): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return fallback;
  if (next.includes("\\") || /[\u0000-\u001f]/.test(next)) return fallback;
  try {
    // Resolving against a dummy origin must keep that origin.
    const url = new URL(next, "http://local.invalid");
    if (url.origin !== "http://local.invalid") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

/** "/login?next=<path>" for sending a signed-out user to log in. */
export function loginUrlWithNext(pathWithQuery: string): string {
  const next = safeNextPath(pathWithQuery, APP_HOME_PATH);
  if (next === APP_HOME_PATH) return LOGIN_PATH;
  return `${LOGIN_PATH}?${NEXT_PARAM}=${encodeURIComponent(next)}`;
}
