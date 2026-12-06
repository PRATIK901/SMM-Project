/**
 * Every action written to the audit log, with the label shown on the Audit
 * log page. Safe for client and server.
 */
export const AUDIT_ACTION_LABELS = {
  "auth.sign_up": "Signed up",
  "auth.sign_in": "Signed in",
  "workspace.created": "Created the workspace",
  "workspace.updated": "Updated workspace settings",
  "invitation.created": "Invited a user",
  "invitation.renewed": "Renewed an invitation link",
  "invitation.revoked": "Revoked an invitation",
  "invitation.accepted": "Joined via invitation",
  "member.role_changed": "Changed a member's role",
  "member.removed": "Removed a member",
  "member.left": "Left the workspace",
  "group.created": "Created a group",
  "group.renamed": "Renamed a group",
  "group.deleted": "Deleted a group",
  "group.profiles_updated": "Changed a group's profiles",
  "tag.created": "Created a tag",
  "tag.updated": "Edited a tag",
  "tag.archived": "Archived a tag",
  "tag.restored": "Restored a tag",
  "tag.deleted": "Deleted a tag",
  "team.created": "Created a team",
  "team.updated": "Edited a team",
  "team.deleted": "Deleted a team",
  "team.members_updated": "Changed a team's members",
  "queue.created": "Created a queue",
  "queue.updated": "Edited a queue",
  "queue.deleted": "Deleted a queue",
  "profile.connected": "Added a social profile",
  "profile.disconnected": "Disconnected a social profile",
  "profile.removed": "Removed a social profile",
  "demo_data.loaded": "Loaded demo data",
  "demo_data.cleared": "Cleared demo data",
  "media.uploaded": "Uploaded a media file",
  "media.imported": "Added a media file from a URL",
  "media.deleted": "Deleted a media file",
  "post.created": "Created a post",
  "post.updated": "Edited a post",
  "post.deleted": "Deleted a post",
  "delivery.rescheduled": "Rescheduled a post",
  "delivery.deleted": "Deleted a scheduled post",
  "job.retried": "Retried a background job",
  "message.replied": "Replied to a message",
  "message.liked": "Liked a message",
  "message.tagged": "Tagged a message",
  "message.untagged": "Removed a tag from a message",
  "message.completed": "Completed a message",
  "message.added_to_case": "Added a message to a case",
  "case.created": "Created a case",
  "case.updated": "Changed a case",
  "case.assigned": "Assigned a case",
  "case.tagged": "Tagged a case",
  "case.untagged": "Removed a tag from a case",
  "case.commented": "Commented on a case",
  "topic.created": "Created a listening topic",
  "topic.updated": "Edited a listening topic",
  "topic.deleted": "Deleted a listening topic",
} as const;

export type AuditAction = keyof typeof AUDIT_ACTION_LABELS;

export function auditActionLabel(action: string): string {
  return action in AUDIT_ACTION_LABELS
    ? AUDIT_ACTION_LABELS[action as AuditAction]
    : action;
}
