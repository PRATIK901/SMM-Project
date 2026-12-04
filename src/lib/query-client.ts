import { isServer, QueryClient } from "@tanstack/react-query";

/**
 * TanStack Query client factory, following the "Advanced Server Rendering"
 * guide for the Next.js App Router.
 */
function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // With SSR, keep a staleTime above 0 so the client does not
        // immediately refetch data that was just rendered on the server.
        staleTime: 60 * 1000,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined;

export function getQueryClient() {
  if (isServer) {
    // Server: always make a new query client (never share between requests).
    return makeQueryClient();
  }
  // Browser: reuse one client so a suspense during the initial render does
  // not throw the client away and create a new one.
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}
