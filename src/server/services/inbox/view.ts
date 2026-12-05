import "server-only";

import { can } from "@/lib/auth/permissions";
import { activityMetadata } from "@/lib/inbox/activity";
import type { InboxFilters } from "@/lib/inbox/filters";
import type {
  InboxCaseOption,
  InboxListItem,
  InboxMessageDetailDto,
  InboxPage,
  InboxThreadMessage,
  InboxVisualMedia,
} from "@/lib/inbox/types";
import { replyPostTypeFor } from "@/providers/networks";
import { capabilitiesFor } from "@/providers/registry";
import type { Capabilities } from "@/providers/types";
import {
  countProfilesInGroup,
  decodeInboxCursor,
  encodeInboxCursor,
  findInboxMessage,
  type InboxListRow,
  listInboxMessages,
  listOpenCases,
} from "@/server/repositories/inbox";
import { listTags } from "@/server/repositories/tags";
import { UserError } from "@/server/user-error";

import type { Actor } from "../actor";

/** The doc's visual_media entries, read defensively from stored JSON. */
export function readVisualMedia(value: unknown): InboxVisualMedia[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const e = entry as Record<string, unknown>;
    const type = e.media_type === "VIDEO" ? "VIDEO" : "PHOTO";
    const url =
      typeof e.media_url === "string" && e.media_url ? e.media_url : null;
    return [{ mediaUrl: url, mediaType: type }];
  });
}

function toListItem(row: InboxListRow): InboxListItem {
  return {
    id: row.id,
    profileId: row.profileId,
    profileName: row.profile.name,
    network: row.network,
    postType: row.postType,
    text: row.text,
    title: row.title,
    fromGuid: row.fromGuid,
    fromName: row.fromName,
    fromScreenName: row.fromScreenName,
    fromProfilePicture: row.fromProfilePicture,
    createdTime: row.createdTime.toISOString(),
    languageCode: row.languageCode,
    mediaCount: readVisualMedia(row.visualMedia).length,
    isReply: row.parentMessageId !== null,
    tags: row.tags.map((t) => t.tag),
    caseId: row.caseLink?.caseId ?? null,
    completed: row.actions.some((a) => a.type === "COMPLETE"),
    replied: row.actions.some((a) => a.type === "REPLY"),
  };
}

/**
 * One page of the inbox. Like the doc: profiles must belong to the group,
 * and an invalid cursor is an error (400).
 */
export async function listInbox(
  workspaceId: string,
  filters: InboxFilters,
): Promise<InboxPage> {
  if (filters.groupId && filters.profileIds?.length) {
    const unique = [...new Set(filters.profileIds)];
    const inGroup = await countProfilesInGroup(
      workspaceId,
      filters.groupId,
      unique,
    );
    if (inGroup !== unique.length) {
      throw new UserError(
        "Every selected profile must belong to the selected group.",
        "profileIds",
      );
    }
  }
  const after = filters.cursor
    ? decodeInboxCursor(filters.cursor, filters.sort)
    : null;
  if (filters.cursor && !after) {
    throw new UserError("Invalid page cursor.", "cursor");
  }
  const rows = await listInboxMessages(workspaceId, filters, after);
  const page = rows.slice(0, filters.limit);
  const last = page.at(-1);
  return {
    data: page.map(toListItem),
    ...(rows.length > filters.limit && last
      ? {
          paging: {
            nextCursor: encodeInboxCursor({
              t: last.createdTime.toISOString(),
              id: last.id,
              s: filters.sort,
            }),
          },
        }
      : {}),
  };
}

function thread(m: {
  id: string;
  postType: InboxThreadMessage["postType"];
  text: string | null;
  fromName: string | null;
  fromScreenName: string | null;
  fromProfilePicture: string | null;
  createdTime: Date;
  visualMedia: unknown;
  sentBy: { name: string | null; email: string } | null;
}): InboxThreadMessage {
  return {
    id: m.id,
    postType: m.postType,
    text: m.text,
    fromName: m.fromName,
    fromScreenName: m.fromScreenName,
    fromProfilePicture: m.fromProfilePicture,
    createdTime: m.createdTime.toISOString(),
    visualMedia: readVisualMedia(m.visualMedia),
    sentByName: m.sentBy ? (m.sentBy.name ?? m.sentBy.email) : null,
  };
}

export function safeCapabilities(
  providerKey: string,
  network: Parameters<typeof capabilitiesFor>[1],
): Capabilities | null {
  try {
    return capabilitiesFor(providerKey, network);
  } catch {
    return null; // No adapter for this profile any more.
  }
}

/** True when the tag may be used on a message of a profile in these groups. */
export function tagAllowedFor(
  tag: { anyGroup: boolean; groups: { groupId: string }[] },
  profileGroupIds: string[],
) {
  return (
    tag.anyGroup || tag.groups.some((g) => profileGroupIds.includes(g.groupId))
  );
}

/** The detail pane: message, thread, tags, case, actions, what the user may do. */
export async function getInboxMessage(
  actor: Actor,
  messageId: string,
): Promise<InboxMessageDetailDto | null> {
  const m = await findInboxMessage(actor.workspaceId, messageId);
  if (!m) return null;
  const capabilities = safeCapabilities(
    m.profile.providerKey,
    m.profile.networkType,
  );
  const connected = m.profile.connectionStatus === "CONNECTED";
  const canInbox = can(actor.role, "inbox.manage");
  const actions = m.actions.map((a) => ({
    id: a.id,
    type: a.type,
    actionTime: a.actionTime.toISOString(),
    actorName: a.actor ? (a.actor.name ?? a.actor.email) : null,
  }));
  const activity = activityMetadata(m.createdTime, actions);
  const completed = m.actions.some((a) => a.type === "COMPLETE");
  const liked = m.actions.some((a) => a.type === "LIKE");
  const profileGroups = m.profile.groups.map((g) => g.groupId);
  const tagIds = new Set(m.tags.map((t) => t.tag.id));
  const availableTags = canInbox
    ? (await listTags(actor.workspaceId))
        .filter(
          (t) =>
            t.active && !tagIds.has(t.id) && tagAllowedFor(t, profileGroups),
        )
        .map((t) => ({ id: t.id, text: t.text }))
    : [];

  const replyType = replyPostTypeFor(m.postType);
  const replyUnavailable = !capabilities
    ? "This profile's network adapter isn't available."
    : !connected
      ? "Reconnect this profile to reply."
      : !capabilities.sendReply
        ? "This network doesn't support replies here."
        : !replyType
          ? "This kind of message can't be replied to."
          : null;

  return {
    ...thread(m),
    guid: m.guid,
    network: m.network,
    contentCategory: m.contentCategory,
    title: m.title,
    permaLink: m.permaLink,
    fromGuid: m.fromGuid,
    languageCode: m.languageCode,
    hashtags: m.hashtags,
    clickthroughLink:
      (m.clickthroughLink as InboxMessageDetailDto["clickthroughLink"]) ?? null,
    reviewRatings:
      (m.reviewRatings as InboxMessageDetailDto["reviewRatings"]) ?? null,
    publishingPostId: m.publishingPostId,
    profile: {
      id: m.profile.id,
      name: m.profile.name,
      nativeName: m.profile.nativeName,
      network: m.profile.networkType,
      connected,
    },
    tags: m.tags.map((t) => t.tag),
    case: m.caseLink
      ? {
          id: m.caseLink.case.id,
          type: m.caseLink.case.type,
          priority: m.caseLink.case.priority,
          status: m.caseLink.case.status,
          createdTime: m.caseLink.case.createdTime.toISOString(),
          messageCount: m.caseLink.case._count.messages,
        }
      : null,
    ancestors: m.ancestors.map(thread),
    replies: m.replies.map(thread),
    actions,
    activity: {
      first: activity.first.map((f) => ({
        key: f.key,
        type: f.type,
        actionTime: f.actionTime.toISOString(),
        actorName: f.actorName,
        timeElapsed: f.timeElapsed,
      })),
      lastUpdate: activity.lastUpdate?.toISOString() ?? null,
    },
    completed,
    liked,
    availableTags,
    can: {
      reply: canInbox && replyUnavailable === null,
      like:
        canInbox && connected && Boolean(capabilities?.likeMessage) && !liked,
      tag: canInbox,
      complete: canInbox && !completed,
      case: can(actor.role, "cases.manage") && !m.caseLink,
    },
    replyUnavailable: canInbox ? replyUnavailable : null,
  };
}

/** Cases a message can be added to. */
export async function listInboxCaseOptions(
  workspaceId: string,
): Promise<InboxCaseOption[]> {
  return (await listOpenCases(workspaceId)).map((c) => {
    const anchor = c.messages[0]?.message;
    const who = anchor?.fromName ?? anchor?.fromScreenName ?? "";
    const text = anchor?.text?.slice(0, 80) ?? "";
    return {
      id: c.id,
      type: c.type,
      priority: c.priority,
      status: c.status,
      createdTime: c.createdTime.toISOString(),
      messageCount: c._count.messages,
      summary: [who, text].filter(Boolean).join(": ") || "No message text",
    };
  });
}
