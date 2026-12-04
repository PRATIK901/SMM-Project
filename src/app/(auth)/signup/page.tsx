import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthCard, OrDivider } from "@/components/auth/auth-card";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { SignupForm } from "@/components/auth/signup-form";
import { APP_HOME_PATH } from "@/lib/auth/redirects";
import { getAuthIdentity } from "@/server/auth/session";

import { FormFallback } from "../form-fallback";

export const metadata: Metadata = { title: "Sign up" };

async function SignupContent() {
  if (await getAuthIdentity()) redirect(APP_HOME_PATH);
  return (
    <>
      <SignupForm />
      <OrDivider />
      <GoogleSignInButton next="/onboarding" />
    </>
  );
}

export default function SignupPage() {
  return (
    <AuthCard
      title="Create your account"
      description="Start your free trial. No card required."
      footer={
        <>
          Already have an account?&nbsp;
          <Link
            href="/login"
            className="text-foreground underline underline-offset-4"
          >
            Log in
          </Link>
        </>
      }
    >
      <Suspense fallback={<FormFallback />}>
        <SignupContent />
      </Suspense>
    </AuthCard>
  );
}
