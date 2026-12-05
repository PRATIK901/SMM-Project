"use client";

import { useState } from "react";
import { toast } from "sonner";

import {
  addDemoSocialProfile,
  disconnectProfile,
  removeProfile,
  syncProfile,
} from "@/app/app/settings/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ConnectionStatus, Network } from "@/generated/prisma/enums";
import {
  type Capabilities,
  CAPABILITY_LABELS,
  USER_FACING_CAPABILITIES,
} from "@/providers/types";

import { ConfirmButton } from "./confirm-button";
import { FormDialog } from "./form-dialog";
import { useAction } from "./use-action";

export interface ProfileRow {
  id: string;
  name: string;
  nativeName: string | null;
  network: Network;
  networkLabel: string;
  status: ConnectionStatus;
  demo: boolean;
  /** Already formatted in the workspace time zone. */
  lastSynced: string | null;
  groups: string[];
  capabilities: Capabilities;
}

export interface NetworkOption {
  network: Network;
  label: string;
  hasRealProvider: boolean;
  capabilities: Capabilities;
}

const STATUS_LABELS: Record<ConnectionStatus, string> = {
  CONNECTED: "Connected",
  NEEDS_REAUTH: "Needs reconnecting",
  DISCONNECTED: "Disconnected",
};

function supported(capabilities: Capabilities) {
  return USER_FACING_CAPABILITIES.filter((c) => capabilities[c])
    .map((c) => CAPABILITY_LABELS[c])
    .join(" · ");
}

function usageText({
  active,
  limit,
}: {
  active: number;
  limit: number | null;
}) {
  const counted = `${active} connected profile${active === 1 ? "" : "s"}`;
  return limit === null
    ? `${counted}. Your plan has no profile limit.`
    : `${counted} of ${limit} allowed by your plan.`;
}

function ConnectDialog({
  open,
  onOpenChange,
  networks,
  full,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  networks: NetworkOption[];
  full: boolean;
}) {
  const { pending, run } = useAction();
  const [adding, setAdding] = useState<Network | null>(null);

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Connect a profile"
      description="Real connections are added once each network's official API documentation is in place. Until then, every network offers a demo profile with realistic sample data."
    >
      {full ? (
        <p role="alert" className="text-sm text-destructive">
          You&apos;ve reached your plan&apos;s profile limit. Disconnect or
          remove a profile to add another.
        </p>
      ) : null}
      <ul className="flex max-h-[60vh] flex-col divide-y overflow-y-auto">
        {networks.map((n) => (
          <li
            key={n.network}
            className="flex items-center justify-between gap-3 py-2"
          >
            <div className="min-w-0">
              <p className="font-medium">{n.label}</p>
              <p className="truncate text-xs text-muted-foreground">
                {supported(n.capabilities)}
              </p>
            </div>
            {n.hasRealProvider ? null : (
              <Button
                size="sm"
                variant="outline"
                disabled={pending || full}
                aria-label={`Add demo profile for ${n.label}`}
                onClick={() => {
                  setAdding(n.network);
                  run(() => addDemoSocialProfile({ network: n.network }), {
                    success: `Demo ${n.label} profile added.`,
                    onSuccess: () => {
                      setAdding(null);
                      onOpenChange(false);
                    },
                    onError: (r) => {
                      setAdding(null);
                      toast.error(r.error ?? "Something went wrong.");
                    },
                  });
                }}
              >
                {pending && adding === n.network
                  ? "Adding…"
                  : "Add demo profile"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      <DialogFooter showCloseButton />
    </FormDialog>
  );
}

function SyncButton({ profile }: { profile: ProfileRow }) {
  const { pending, run } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={`Sync ${profile.name} (${profile.networkLabel})`}
      onClick={() =>
        run(() => syncProfile({ id: profile.id }), {
          onSuccess: (r) =>
            toast.success(
              r.messages === 0
                ? "Up to date."
                : `Synced ${r.messages} new message${r.messages === 1 ? "" : "s"}.`,
            ),
        })
      }
    >
      {pending ? "Syncing…" : "Sync"}
    </Button>
  );
}

export function ProfilesSettings({
  profiles,
  networks,
  usage,
}: {
  profiles: ProfileRow[];
  networks: NetworkOption[];
  usage: { active: number; limit: number | null };
}) {
  const [connecting, setConnecting] = useState(false);
  const full = usage.limit !== null && usage.active >= usage.limit;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{usageText(usage)}</p>
        <Button onClick={() => setConnecting(true)}>Connect a profile</Button>
      </div>
      <ConnectDialog
        open={connecting}
        onOpenChange={setConnecting}
        networks={networks}
        full={full}
      />

      <section className="flex flex-col gap-3" aria-labelledby="profiles-list">
        <h2 id="profiles-list" className="text-lg font-semibold">
          Social profiles
        </h2>
        {profiles.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No profiles yet. Use “Connect a profile” to add one.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Profile</TableHead>
                <TableHead>Network</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last synced</TableHead>
                <TableHead>Groups</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profiles.map((p) => {
                const label = `${p.name} (${p.networkLabel})`;
                const connected = p.status !== "DISCONNECTED";
                return (
                  <TableRow key={p.id}>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="flex items-center gap-2 font-medium">
                          {p.name}
                          {p.demo ? (
                            <Badge variant="secondary">Demo</Badge>
                          ) : null}
                        </span>
                        {p.nativeName ? (
                          <span className="text-xs text-muted-foreground">
                            @{p.nativeName}
                          </span>
                        ) : null}
                        <span className="text-xs text-muted-foreground">
                          {supported(p.capabilities)}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>{p.networkLabel}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          p.status === "CONNECTED"
                            ? "default"
                            : p.status === "NEEDS_REAUTH"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {STATUS_LABELS[p.status]}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {p.lastSynced ?? "Never"}
                    </TableCell>
                    <TableCell>
                      {p.groups.length ? p.groups.join(", ") : "—"}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {connected && p.capabilities.fetchMessages ? (
                        <SyncButton profile={p} />
                      ) : null}
                      {connected ? (
                        <ConfirmButton
                          label="Disconnect"
                          triggerLabel={`Disconnect ${label}`}
                          title={`Disconnect ${p.name}?`}
                          description="We stop syncing it and delete its stored access tokens. Its messages and metrics stay, and it no longer counts toward your plan's profile limit."
                          confirmLabel="Disconnect"
                          success="Profile disconnected."
                          action={() => disconnectProfile({ id: p.id })}
                        />
                      ) : null}
                      <ConfirmButton
                        label="Remove"
                        triggerLabel={`Remove ${label}`}
                        title={`Remove ${p.name}?`}
                        description="This deletes the profile and all of its messages, metrics and post deliveries. It can't be undone."
                        confirmLabel="Remove profile"
                        success="Profile removed."
                        action={() => removeProfile({ id: p.id })}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
