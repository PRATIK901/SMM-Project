"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import {
  changeRole,
  inviteUser,
  removeUser,
  renewInvitation,
  revokeInvitation,
} from "@/app/app/settings/actions";
import { applyServerFieldErrors } from "@/components/forms/apply-server-errors";
import { FormAlert } from "@/components/forms/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { assignableRoles, canManageMember } from "@/lib/auth/permissions";
import { ROLE_LABELS, type Role } from "@/lib/auth/roles";
import { type InviteInput, inviteSchema } from "@/lib/settings/schemas";

import { ConfirmButton } from "./confirm-button";
import { type IssuedLink, InviteLinkDialog } from "./invite-link-dialog";
import { SelectField } from "./select-field";
import { useAction } from "./use-action";

export interface MemberRow {
  userId: string;
  name: string | null;
  email: string;
  role: Role;
  joined: string;
}

export interface InvitationRow {
  id: string;
  email: string;
  role: Role;
  expires: string;
  invitedBy: string | null;
}

function InviteForm({
  actorRole,
  onIssued,
}: {
  actorRole: Role;
  onIssued: (link: IssuedLink) => void;
}) {
  const { pending, run } = useAction();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<InviteInput>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: "", role: "MEMBER" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    run(() => inviteUser(values), {
      success: "Invitation created.",
      onSuccess: (link) => {
        form.reset({ email: "", role: values.role });
        onIssued(link);
      },
      onError: (r) => {
        setFormError(r.error ?? null);
        applyServerFieldErrors(form.setError, r.fieldErrors);
      },
    });
  });

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label="Invite a user"
      className="flex flex-col gap-3"
    >
      <FormAlert message={formError} />
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-start">
        <TextField
          id="invite-email"
          label="Email"
          type="email"
          autoComplete="off"
          placeholder="name@company.com"
          error={errors.email?.message}
          {...form.register("email")}
        />
        <SelectField
          id="invite-role"
          label="Role"
          options={assignableRoles(actorRole).map((r) => ({
            value: r,
            label: ROLE_LABELS[r],
          }))}
          error={errors.role?.message}
          {...form.register("role")}
        />
        <Button type="submit" disabled={pending} className="sm:mt-6">
          {pending ? "Inviting…" : "Invite"}
        </Button>
      </div>
    </form>
  );
}

function RoleSelect({
  member,
  actorRole,
}: {
  member: MemberRow;
  actorRole: Role;
}) {
  const { pending, run } = useAction();
  const options = [
    ...new Set<Role>([member.role, ...assignableRoles(actorRole)]),
  ];
  return (
    <NativeSelect
      aria-label={`Role for ${member.name ?? member.email}`}
      value={member.role}
      disabled={pending}
      onChange={(e) => {
        const role = e.target.value as Role;
        run(() => changeRole({ userId: member.userId, role }), {
          success: `${member.name ?? member.email} is now ${ROLE_LABELS[role].toLowerCase()}.`,
        });
      }}
    >
      {options.map((r) => (
        <NativeSelectOption key={r} value={r}>
          {ROLE_LABELS[r]}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function RenewButton({
  invitation,
  onIssued,
}: {
  invitation: InvitationRow;
  onIssued: (link: IssuedLink) => void;
}) {
  const { pending, run } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={`Get a new link for ${invitation.email}`}
      onClick={() =>
        run(() => renewInvitation({ id: invitation.id }), {
          onSuccess: onIssued,
        })
      }
    >
      New link
    </Button>
  );
}

export function UsersSettings({
  actorRole,
  actorUserId,
  members,
  invitations,
}: {
  actorRole: Role;
  actorUserId: string;
  members: MemberRow[];
  invitations: InvitationRow[];
}) {
  const [issued, setIssued] = useState<IssuedLink | null>(null);

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4" aria-labelledby="invite-heading">
        <h2 id="invite-heading" className="text-lg font-semibold">
          Invite a user
        </h2>
        <InviteForm actorRole={actorRole} onIssued={setIssued} />
      </section>

      <section
        className="flex flex-col gap-3"
        aria-labelledby="members-heading"
      >
        <div>
          <h2 id="members-heading" className="text-lg font-semibold">
            Members
          </h2>
          <p className="text-sm text-muted-foreground">
            {members.length} {members.length === 1 ? "person" : "people"} in
            this workspace.
          </p>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((member) => {
              const self = member.userId === actorUserId;
              const manageable = canManageMember(actorRole, member.role);
              const display = member.name ?? member.email;
              return (
                <TableRow key={member.userId}>
                  <TableCell className="font-medium">
                    {member.name ?? "—"}
                    {self ? (
                      <Badge variant="secondary" className="ml-2">
                        You
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell>{member.email}</TableCell>
                  <TableCell>
                    {manageable ? (
                      <RoleSelect member={member} actorRole={actorRole} />
                    ) : (
                      ROLE_LABELS[member.role]
                    )}
                  </TableCell>
                  <TableCell>{member.joined}</TableCell>
                  <TableCell className="text-right">
                    {manageable || self ? (
                      <ConfirmButton
                        label={self ? "Leave" : "Remove"}
                        triggerLabel={
                          self ? "Leave workspace" : `Remove ${display}`
                        }
                        title={
                          self ? "Leave this workspace?" : `Remove ${display}?`
                        }
                        description={
                          self
                            ? "You will lose access to this workspace until someone invites you again."
                            : `${display} will lose access to this workspace and be removed from its teams.`
                        }
                        confirmLabel={self ? "Leave" : "Remove"}
                        success={
                          self
                            ? "You left the workspace."
                            : `${display} was removed.`
                        }
                        action={() => removeUser({ userId: member.userId })}
                      />
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </section>

      <section
        className="flex flex-col gap-3"
        aria-labelledby="invitations-heading"
      >
        <h2 id="invitations-heading" className="text-lg font-semibold">
          Pending invitations
        </h2>
        {invitations.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No pending invitations.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>Invited by</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invitations.map((invitation) => (
                <TableRow key={invitation.id}>
                  <TableCell className="font-medium">
                    {invitation.email}
                  </TableCell>
                  <TableCell>{ROLE_LABELS[invitation.role]}</TableCell>
                  <TableCell>{invitation.expires}</TableCell>
                  <TableCell>{invitation.invitedBy ?? "—"}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {canManageMember(actorRole, invitation.role) ? (
                      <>
                        <RenewButton
                          invitation={invitation}
                          onIssued={setIssued}
                        />
                        <ConfirmButton
                          label="Revoke"
                          triggerLabel={`Revoke invitation for ${invitation.email}`}
                          title="Revoke this invitation?"
                          description={`The link sent to ${invitation.email} will stop working.`}
                          confirmLabel="Revoke"
                          success="Invitation revoked."
                          action={() => revokeInvitation({ id: invitation.id })}
                        />
                      </>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <InviteLinkDialog link={issued} onClose={() => setIssued(null)} />
    </div>
  );
}
