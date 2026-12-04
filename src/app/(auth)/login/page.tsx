import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthCard, OrDivider } from "@/components/auth/auth-card";
import { AuthSwitchLink } from "@/components/auth/auth-switch-link";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { LoginForm } from "@/components/auth/login-form";
import { LOGIN_ERROR_MESSAGES } from "@/lib/auth/errors";
import { NEXT_PARAM, safeNextPath } from "@/lib/auth/redirects";
import { getAuthIdentity } from "@/server/auth/session";

import { FormFallback } from "../form-fallback";

export const metadata: Metadata = { title: "Log in" };

function first(value: string | string[] | undefined): string | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

async function LoginContent({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = first(params[NEXT_PARAM]);
  if (await getAuthIdentity()) redirect(safeNextPath(next));

  const errorCode = first(params.error);
  const initialError = errorCode
    ? (LOGIN_ERROR_MESSAGES[errorCode] ?? null)
    : null;

  return (
    <>
      <LoginForm next={next} initialError={initialError} />
      <OrDivider />
      <GoogleSignInButton next={next} />
    </>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <AuthCard
      title="Log in"
      description="Welcome back. Log in to your account."
      footer={
        <>
          No account yet?&nbsp;
          <Suspense
            fallback={
              <Link
                href="/signup"
                className="text-foreground underline underline-offset-4"
              >
                Sign up
              </Link>
            }
          >
            <AuthSwitchLink href="/signup">Sign up</AuthSwitchLink>
          </Suspense>
        </>
      }
    >
      <Suspense fallback={<FormFallback />}>
        <LoginContent {...props} />
      </Suspense>
    </AuthCard>
  );
}
