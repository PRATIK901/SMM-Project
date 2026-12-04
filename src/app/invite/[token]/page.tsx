import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";

import { AcceptInvitationButton } from "@/components/invite/accept-invitation-button";
import { SwitchAccountButton } from "@/components/invite/switch-account-button";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { APP_NAME, LOGO_PATH } from "@/config/brand";
import { NEXT_PARAM } from "@/lib/auth/redirects";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { invitePath, sameEmail } from "@/lib/settings/invitations";
import { getAuthIdentity } from "@/server/auth/session";
import { previewInvitation } from "@/server/services/settings/invitations";

export const metadata: Metadata = {
  title: "Invitation",
  // The URL holds a secret token: keep it out of referrers and indexes.
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

function Frame({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children?: ReactNode;
}) {
  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>
          <h1 className="text-xl font-semibold">{title}</h1>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      {children ? (
        <CardContent className="flex flex-col gap-3">{children}</CardContent>
      ) : null}
    </Card>
  );
}

const UNUSABLE: Record<"invalid" | "expired" | "revoked" | "accepted", string> =
  {
    invalid:
      "This invitation link isn't valid. Check that you copied all of it.",
    expired:
      "This invitation has expired. Ask the person who invited you for a new link.",
    revoked:
      "This invitation was withdrawn. Ask the person who invited you for a new link.",
    accepted: "This invitation has already been used.",
  };

async function InvitationContent({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  await connection(); // expiry is checked against the current time
  const preview = await previewInvitation(token);

  if (preview.status !== "pending") {
    return (
      <Frame
        title="Invitation unavailable"
        description={UNUSABLE[preview.status]}
      >
        <Link href="/app" className={buttonVariants({ variant: "outline" })}>
          Go to the app
        </Link>
      </Frame>
    );
  }

  const path = invitePath(token);
  const next = `${NEXT_PARAM}=${encodeURIComponent(path)}`;
  const intro = (
    <>
      You&apos;ve been invited to join <strong>{preview.workspaceName}</strong>{" "}
      as {ROLE_LABELS[preview.role].toLowerCase()}.
    </>
  );
  const identity = await getAuthIdentity();

  if (!identity) {
    return (
      <Frame title={`Join ${preview.workspaceName}`} description={intro}>
        <p className="text-sm text-muted-foreground">
          Sign up or log in with <strong>{preview.email}</strong> to accept.
        </p>
        <Link href={`/signup?${next}`} className={buttonVariants()}>
          Sign up
        </Link>
        <Link
          href={`/login?${next}`}
          className={buttonVariants({ variant: "outline" })}
        >
          Log in
        </Link>
      </Frame>
    );
  }

  if (!identity.email || !sameEmail(identity.email, preview.email)) {
    return (
      <Frame title="Wrong account" description={intro}>
        <p className="text-sm text-muted-foreground" role="status">
          This invitation is for <strong>{preview.email}</strong>, but
          you&apos;re logged in as <strong>{identity.email}</strong>.
        </p>
        <SwitchAccountButton returnTo={path} />
      </Frame>
    );
  }

  return (
    <Frame title={`Join ${preview.workspaceName}`} description={intro}>
      <AcceptInvitationButton
        token={token}
        workspaceName={preview.workspaceName}
      />
    </Frame>
  );
}

export default function InvitationPage(props: PageProps<"/invite/[token]">) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <Link href="/" className="flex items-center gap-2 font-semibold">
        <Image src={LOGO_PATH} alt="" width={28} height={28} />
        {APP_NAME}
      </Link>
      <Suspense
        fallback={
          <div className="h-48 w-full max-w-md animate-pulse rounded-xl bg-muted" />
        }
      >
        <InvitationContent {...props} />
      </Suspense>
    </main>
  );
}
