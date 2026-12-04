import "server-only";

import { addDays } from "date-fns";

import { APP_NAME } from "@/config/brand";
import { canAssignRole, canManageMember } from "@/lib/auth/permissions";
import { ROLE_LABELS, type Role } from "@/lib/auth/roles";
import {
  INVITATION_TTL_DAYS,
  invitationStatus,
  type InvitationStatus,
  invitePath,
  sameEmail,
} from "@/lib/settings/invitations";
import { UserError } from "@/server/user-error";
import { getDb } from "@/server/db";
import { sendEmail } from "@/server/email/send-email";
import {
  generateInvitationToken,
  hashInvitationToken,
  isWellFormedToken,
} from "@/server/invitations/token";
import {
  createInvitation,
  findInvitationByTokenHash,
  findOpenInvitation,
  markInvitationAccepted,
  renewInvitation,
  revokeInvitation,
  revokeOpenInvitationsForEmail,
} from "@/server/repositories/invitations";
import {
  createMembership,
  findMemberByEmail,
  findMembership,
} from "@/server/repositories/memberships";

import { type Actor, audit } from "../actor";

const NOT_FOUND = "That invitation no longer exists.";

export interface IssuedInvitation {
  id: string;
  email: string;
  /** The full link. Shown once; only its hash is stored. */
  url: string;
  expiresAt: Date;
  emailSent: boolean;
}

async function sendInvitationEmail(
  email: string,
  workspaceName: string,
  role: Role,
  url: string,
) {
  const result = await sendEmail({
    to: email,
    subject: `You're invited to ${workspaceName} on ${APP_NAME}`,
    text: `You've been invited to join ${workspaceName} as ${ROLE_LABELS[role]}.\n\nAccept the invitation: ${url}\n\nThis link expires in ${INVITATION_TTL_DAYS} days.`,
  });
  return result.sent;
}

/**
 * Invites `email` with `role`. Any open invitation for the same email is
 * revoked, so only the newest link works.
 */
export async function inviteMember(
  actor: Actor,
  input: { email: string; role: Role },
  context: { origin: string; workspaceName: string },
  now = new Date(),
): Promise<IssuedInvitation> {
  if (!canAssignRole(actor.role, input.role)) {
    throw new UserError("Only an owner can invite an owner.", "role");
  }
  const { token, hash } = generateInvitationToken();
  const expiresAt = addDays(now, INVITATION_TTL_DAYS);

  const invitation = await getDb().$transaction(async (tx) => {
    if (await findMemberByEmail(actor.workspaceId, input.email, tx)) {
      throw new UserError("This person is already a member.", "email");
    }
    await revokeOpenInvitationsForEmail(
      actor.workspaceId,
      input.email,
      now,
      tx,
    );
    const created = await createInvitation(
      {
        workspaceId: actor.workspaceId,
        email: input.email,
        role: input.role,
        tokenHash: hash,
        expiresAt,
        invitedById: actor.userId,
      },
      tx,
    );
    await audit(
      tx,
      actor,
      "invitation.created",
      { type: "invitation", id: created.id },
      { email: input.email, role: input.role },
    );
    return created;
  });

  const url = `${context.origin}${invitePath(token)}`;
  const emailSent = await sendInvitationEmail(
    input.email,
    context.workspaceName,
    input.role,
    url,
  );
  return { id: invitation.id, email: input.email, url, expiresAt, emailSent };
}

/** Issues a new link (and a new 7-day expiry) for an open invitation. */
export async function renewMemberInvitation(
  actor: Actor,
  input: { id: string },
  context: { origin: string; workspaceName: string },
  now = new Date(),
): Promise<IssuedInvitation> {
  const { token, hash } = generateInvitationToken();
  const expiresAt = addDays(now, INVITATION_TTL_DAYS);

  const invitation = await getDb().$transaction(async (tx) => {
    const open = await findOpenInvitation(actor.workspaceId, input.id, tx);
    if (!open) throw new UserError(NOT_FOUND);
    if (!canManageMember(actor.role, open.role)) {
      throw new UserError("Only an owner can manage an owner invitation.");
    }
    await renewInvitation(
      actor.workspaceId,
      input.id,
      { tokenHash: hash, expiresAt },
      tx,
    );
    await audit(
      tx,
      actor,
      "invitation.renewed",
      { type: "invitation", id: open.id },
      { email: open.email, role: open.role },
    );
    return open;
  });

  const url = `${context.origin}${invitePath(token)}`;
  const emailSent = await sendInvitationEmail(
    invitation.email,
    context.workspaceName,
    invitation.role,
    url,
  );
  return {
    id: invitation.id,
    email: invitation.email,
    url,
    expiresAt,
    emailSent,
  };
}

export async function revokeMemberInvitation(
  actor: Actor,
  input: { id: string },
  now = new Date(),
) {
  await getDb().$transaction(async (tx) => {
    const open = await findOpenInvitation(actor.workspaceId, input.id, tx);
    if (!open) throw new UserError(NOT_FOUND);
    if (!canManageMember(actor.role, open.role)) {
      throw new UserError("Only an owner can manage an owner invitation.");
    }
    await revokeInvitation(actor.workspaceId, input.id, now, tx);
    await audit(
      tx,
      actor,
      "invitation.revoked",
      { type: "invitation", id: open.id },
      { email: open.email, role: open.role },
    );
  });
}

export type InvitationPreview =
  | { status: "invalid" }
  | {
      status: InvitationStatus;
      workspaceName: string;
      email: string;
      role: Role;
    };

/** What the /invite/[token] page shows. Reveals nothing for a bad token. */
export async function previewInvitation(
  token: string,
  now = new Date(),
): Promise<InvitationPreview> {
  if (!isWellFormedToken(token)) return { status: "invalid" };
  const invitation = await findInvitationByTokenHash(
    hashInvitationToken(token),
  );
  if (!invitation) return { status: "invalid" };
  return {
    status: invitationStatus(invitation, now),
    workspaceName: invitation.workspace.name,
    email: invitation.email,
    role: invitation.role,
  };
}

export const INVITATION_UNUSABLE =
  "This invitation link is no longer valid. Ask for a new one.";

/**
 * Accepts an invitation for the signed-in user. Only the invited email can
 * accept. If they are already a member, their role is left unchanged.
 */
export async function acceptInvitation(
  user: { id: string; email: string },
  token: string,
  now = new Date(),
): Promise<{ workspaceId: string; joined: boolean }> {
  if (!isWellFormedToken(token)) throw new UserError(INVITATION_UNUSABLE);
  const tokenHash = hashInvitationToken(token);

  return getDb().$transaction(async (tx) => {
    const invitation = await findInvitationByTokenHash(tokenHash, tx);
    if (!invitation || invitationStatus(invitation, now) !== "pending") {
      throw new UserError(INVITATION_UNUSABLE);
    }
    if (!sameEmail(invitation.email, user.email)) {
      throw new UserError(
        `This invitation is for ${invitation.email}. Log in with that email to accept it.`,
      );
    }
    const workspaceId = invitation.workspaceId;
    const accepted = await markInvitationAccepted(
      workspaceId,
      invitation.id,
      user.id,
      now,
      tx,
    );
    if (accepted === 0) throw new UserError(INVITATION_UNUSABLE);

    const existing = await findMembership(workspaceId, user.id, tx);
    if (!existing) {
      await createMembership(
        { workspaceId, userId: user.id, role: invitation.role },
        tx,
      );
    }
    await audit(
      tx,
      { workspaceId, userId: user.id, role: existing?.role ?? invitation.role },
      "invitation.accepted",
      { type: "invitation", id: invitation.id },
      { email: invitation.email, role: invitation.role, joined: !existing },
    );
    return { workspaceId, joined: !existing };
  });
}
