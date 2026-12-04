import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { CreateWorkspaceForm } from "@/components/onboarding/create-workspace-form";
import { APP_NAME, LOGO_PATH } from "@/config/brand";
import { TRIAL_DAYS } from "@/config/plans";
import { APP_HOME_PATH, LOGIN_PATH } from "@/lib/auth/redirects";
import { getCurrentUser } from "@/server/auth/access";
import { listMembershipsForUser } from "@/server/repositories/memberships";

import { FormFallback } from "../(auth)/form-fallback";

export const metadata: Metadata = { title: "Create your workspace" };

/**
 * First-login onboarding. Users who already belong to a workspace go to the
 * app unless they asked to create another one (?new=1).
 * Part 4 adds invitations: invited users join the inviting workspace instead.
 */
async function OnboardingContent({ searchParams }: PageProps<"/onboarding">) {
  const user = await getCurrentUser();
  if (!user) redirect(LOGIN_PATH);

  const { new: wantsNew } = await searchParams;
  const memberships = await listMembershipsForUser(user.id);
  if (memberships.length > 0 && !wantsNew) redirect(APP_HOME_PATH);

  return <CreateWorkspaceForm trialDays={TRIAL_DAYS} />;
}

export default function OnboardingPage(props: PageProps<"/onboarding">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-muted/40 p-6">
      <div className="flex items-center gap-2 font-semibold">
        <Image src={LOGO_PATH} alt="" width={28} height={28} />
        {APP_NAME}
      </div>
      <AuthCard
        title="Create your workspace"
        description={`A workspace holds your team, social profiles and posts. You'll get a ${TRIAL_DAYS}-day free trial.`}
      >
        <Suspense fallback={<FormFallback />}>
          <OnboardingContent {...props} />
        </Suspense>
      </AuthCard>
    </main>
  );
}
