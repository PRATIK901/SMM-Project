/** Invitation rules shared by client and server. */

/** How long an invitation link works (chosen by the product owner). */
export const INVITATION_TTL_DAYS = 7;

export const INVITE_PATH_PREFIX = "/invite/";

export function invitePath(token: string): string {
  return `${INVITE_PATH_PREFIX}${encodeURIComponent(token)}`;
}

export type InvitationStatus = "pending" | "expired" | "revoked" | "accepted";

export function invitationStatus(
  invitation: {
    expiresAt: Date;
    acceptedAt: Date | null;
    revokedAt: Date | null;
  },
  now: Date,
): InvitationStatus {
  if (invitation.acceptedAt) return "accepted";
  if (invitation.revokedAt) return "revoked";
  if (invitation.expiresAt.getTime() <= now.getTime()) return "expired";
  return "pending";
}

/** Emails compare case-insensitively (stored lower-cased). */
export function sameEmail(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}
