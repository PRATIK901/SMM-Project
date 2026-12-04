"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { NEXT_PARAM } from "@/lib/auth/redirects";

/**
 * Link between /login and /signup that keeps the ?next= return URL, so an
 * invited person who switches forms still comes back to their invitation.
 */
export function AuthSwitchLink({
  href,
  children,
}: {
  href: "/login" | "/signup";
  children: React.ReactNode;
}) {
  const next = useSearchParams().get(NEXT_PARAM);
  return (
    <Link
      href={next ? `${href}?${NEXT_PARAM}=${encodeURIComponent(next)}` : href}
      className="text-foreground underline underline-offset-4"
    >
      {children}
    </Link>
  );
}
