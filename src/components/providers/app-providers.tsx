"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { getQueryClient } from "@/lib/query-client";

/** Client-side providers shared by every page. */
export function AppProviders({ children }: { children: ReactNode }) {
  // Not wrapped in useState on purpose: see getQueryClient().
  const queryClient = getQueryClient();
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
