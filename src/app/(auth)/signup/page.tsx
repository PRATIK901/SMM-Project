import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthCard, OrDivider } from "@/components/auth/auth-card";
import { AuthSwitchLink } from "@/components/auth/auth-switch-link";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { SignupForm } from "@/components/auth/signup-form";
import {
  APP_HOME_PATH,
  NEXT_PARAM,
  ONBOARDING_PATH,
  safeNextPath,
} from "@/lib/auth/redirects";
import { getAuthIdentity } from "@/server/auth/session";

import { FormFallback } from "../form-fallback";

export const metadata: Metadata = { title: "Sign up" };

async function SignupContent({ searchParams }: PageProps<"/signup">) {
  const raw = (await searchParams)[NEXT_PARAM];
  const next = typeof raw === "string" ? safeNextPath(raw) : null;
  if (await getAuthIdentity()) redirect(next ?? APP_HOME_PATH);
  return (
    <>
      <SignupForm next={next} />
      <OrDivider />
      <GoogleSignInButton next={next ?? ONBOARDING_PATH} />
    </>
  );
}

export default function SignupPage(props: PageProps<"/signup">) {
  return (
    <AuthCard
      title="Create your account"
      description="Start your free trial. No card required."
      footer={
        <>
          Already have an account?&nbsp;
          <Suspense
            fallback={
              <Link
                href="/login"
                className="text-foreground underline underline-offset-4"
              >
                Log in
              </Link>
            }
          >
            <AuthSwitchLink href="/login">Log in</AuthSwitchLink>
          </Suspense>
        </>
      }
    >
      <Suspense fallback={<FormFallback />}>
        <SignupContent {...props} />
      </Suspense>
    </AuthCard>
  );
}
