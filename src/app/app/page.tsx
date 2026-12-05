import { differenceInCalendarDays } from "date-fns";
import type { Metadata } from "next";
import { Suspense } from "react";

import { DemoDataCard } from "@/components/home/demo-data-card";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { can } from "@/lib/auth/permissions";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { formatForUser } from "@/lib/dates";
import { requireWorkspacePage } from "@/server/auth/responses";
import { findSubscription } from "@/server/repositories/subscriptions";
import { demoDataStatus } from "@/server/services/demo-data";

export const metadata: Metadata = { title: "Dashboard" };

async function Dashboard() {
  const { user, workspace, role } = await requireWorkspacePage();
  const [subscription, demo] = await Promise.all([
    findSubscription(workspace.id),
    demoDataStatus(workspace.id),
  ]);
  // Offer demo data to empty workspaces; offer to clear it once loaded.
  const showDemo =
    can(role, "settings.manage") && (demo.loaded || demo.activeProfiles === 0);
  const trialEndsAt = subscription?.trialEndsAt ?? null;
  const daysLeft = trialEndsAt
    ? Math.max(0, differenceInCalendarDays(trialEndsAt, new Date()))
    : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Welcome{user.name ? `, ${user.name}` : ""}
        </h1>
        <p className="text-muted-foreground">
          You&apos;re in <strong>{workspace.name}</strong> as{" "}
          {ROLE_LABELS[role].toLowerCase()}.
        </p>
      </div>
      {subscription ? (
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>
              <h2>{subscription.plan.name} plan</h2>
            </CardTitle>
            <CardDescription>
              Status: {subscription.status.toLowerCase()}
            </CardDescription>
          </CardHeader>
          {trialEndsAt && subscription.status === "TRIALING" ? (
            <CardContent className="text-sm">
              Trial ends {formatForUser(trialEndsAt, workspace.timezone, "PPP")}
              {daysLeft !== null ? ` (${daysLeft} days left)` : ""}.
            </CardContent>
          ) : null}
        </Card>
      ) : null}
      {showDemo ? <DemoDataCard loaded={demo.loaded} /> : null}
    </div>
  );
}

export default function AppHomePage() {
  return (
    <Suspense
      fallback={<div className="h-24 animate-pulse rounded-lg bg-muted" />}
    >
      <Dashboard />
    </Suspense>
  );
}
