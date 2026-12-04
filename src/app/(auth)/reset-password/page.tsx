import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { getAuthIdentity } from "@/server/auth/session";

import { FormFallback } from "../form-fallback";

export const metadata: Metadata = { title: "Set a new password" };

/** The reset link (via /auth/callback) signs the user in before this page. */
async function ResetContent() {
  if (!(await getAuthIdentity())) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        This reset link is invalid or has expired.{" "}
        <Link
          href="/forgot-password"
          className="text-foreground underline underline-offset-4"
        >
          Request a new link
        </Link>
        .
      </p>
    );
  }
  return <ResetPasswordForm />;
}

export default function ResetPasswordPage() {
  return (
    <AuthCard
      title="Set a new password"
      description="Choose a new password for your account."
    >
      <Suspense fallback={<FormFallback />}>
        <ResetContent />
      </Suspense>
    </AuthCard>
  );
}
