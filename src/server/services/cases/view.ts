import "server-only";

import { can } from "@/lib/auth/permissions";
import type { CaseFilters } from "@/lib/cases/filters";
import {
  CASE_PRIORITY_LABELS,
  CASE_STATUS_LABELS,
  CASE_TYPE_LABELS,
} from "@/lib/cases/labels";
import type {
  CaseDetailDto,
  CaseListItem,
  CaseOptions,
  CasePage,
  CaseTimelineEntry,
  CaseUser,
} from "@/lib/cases/types";
import { replyPostTypeFor } from "@/providers/networks";
import {
  type CaseDetailRow,
  type CaseListRow,
  decodeCaseCursor,
  encodeCaseCursor,
  findCaseDetail,
  listCaseOptions,
  listCases,
} from "@/server/repositories/cases";
import { UserError } from "@/server/user-error";

import type { Actor } from "../actor";
import { readVisualMedia, safeCapabilities } from "../inbox/view";
import { canWorkCases } from "./core";

function user(
  u: { id: string; name: string | null; email: string } | null,
): CaseUser | null {
  return u ? { id: u.id, name: u.name ?? u.email } : null;
}

function snippet(text: string | null, max = 140) {
  if (!text) return null;
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

function toListItem(row: CaseListRow): CaseListItem {
  const anchor = row.messages[0]?.message ?? null;
  return {
    id: row.id,
    title:
      snippet(anchor?.title ?? null) ??
      snippet(anchor?.text ?? null) ??
      "(No text)",
    from: anchor
      ? (anchor.fromName ??
        (anchor.fromScreenName ? `@${anchor.fromScreenName}` : null))
      : null,
    network: anchor?.network ?? null,
    postType: anchor?.postType ?? null,
    type: row.type,
    priority: row.priority,
    status: row.status,
    queue: row.queue,
    assignees: row.assignees.map((a) => user(a.user)!),
    assignedBy: row.assignedByRule ? "rule" : user(row.assignedBy),
    createdBy: user(row.createdBy),
    tags: row.tags.map((t) => t.tag),
    createdTime: row.createdTime.toISOString(),
    updatedTime: row.updatedTime.toISOString(),
    latestActivityTime: row.latestActivityTime.toISOString(),
    lastClosedTime: row.lastClosedTime?.toISOString() ?? null,
    messageCount: row._count.messages,
    commentCount: row._count.comments,
  };
}

/** One page of cases, with a next-page cursor like the doc's paging. */
export async function listCasesPage(
  workspaceId: string,
  filters: CaseFilters,
): Promise<CasePage> {
  const after = filters.cursor
    ? decodeCaseCursor(filters.cursor, filters.sort)
    : null;
  if (filters.cursor && !after) {
    throw new UserError("Invalid page cursor.", "cursor");
  }
  const rows = await listCases(workspaceId, filters, after);
  const page = rows.slice(0, filters.limit);
  const last = page.at(-1);
  const field = filters.sort.startsWith("updated_time")
    ? "updatedTime"
    : "createdTime";
  return {
    data: page.map(toListItem),
    ...(rows.length > filters.limit && last
      ? {
          paging: {
            nextCursor: encodeCaseCursor({
              t: last[field].toISOString(),
              id: last.id,
              s: filters.sort,
            }),
          },
        }
      : {}),
  };
}

const label = (map: Record<string, string>, value: unknown) =>
  value === null || value === undefined
    ? "none"
    : (map[String(value)] ?? String(value));

/** A plain description of a history entry. */
function describeEvent(
  e: CaseDetailRow["events"][number],
  names: { users: Map<string, string>; queues: Map<string, string> },
): string {
  const data = (e.data ?? {}) as Record<string, unknown>;
  const people = (ids: unknown) =>
    Array.isArray(ids) && ids.length > 0
      ? ids
          .map((id) => names.users.get(String(id)) ?? "a former member")
          .join(", ")
      : "nobody";
  const queue = (id: unknown) =>
    id ? (names.queues.get(String(id)) ?? "a deleted queue") : "no queue";
  switch (e.type) {
    case "CREATED":
      return `Created the case${data.messages ? ` from ${String(data.messages)} message${data.messages === 1 ? "" : "s"}` : ""}${data.queueId ? ` in ${queue(data.queueId)}` : ""}`;
    case "STATUS_CHANGED":
      return `Status: ${label(CASE_STATUS_LABELS, data.from)} → ${label(CASE_STATUS_LABELS, data.to)}`;
    case "PRIORITY_CHANGED":
      return `Priority: ${label(CASE_PRIORITY_LABELS, data.from)} → ${label(CASE_PRIORITY_LABELS, data.to)}`;
    case "TYPE_CHANGED":
      return `Type: ${label(CASE_TYPE_LABELS, data.from)} → ${label(CASE_TYPE_LABELS, data.to)}`;
    case "QUEUE_CHANGED":
      return `Queue: ${queue(data.from)} → ${queue(data.to)}`;
    case "ASSIGNED":
      return e.byRule
        ? `Assigned to ${people(data.to)} (queue round-robin)`
        : `Assignees: ${people(data.from)} → ${people(data.to)}`;
    case "TAG_ADDED":
      return `Added tag “${String(data.text ?? "deleted tag")}”`;
    case "TAG_REMOVED":
      return `Removed tag “${String(data.text ?? "deleted tag")}”`;
    case "MESSAGES_ADDED":
      return `Added ${String(data.count ?? "")} message${data.count === 1 ? "" : "s"}`;
  }
}

/** The case page: fields, tags with who/when, and one timeline. */
export async function getCaseDetail(
  actor: Actor,
  caseId: string,
): Promise<{ detail: CaseDetailDto; options: CaseOptions } | null> {
  const [row, rawOptions] = await Promise.all([
    findCaseDetail(actor.workspaceId, caseId),
    listCaseOptions(actor.workspaceId),
  ]);
  if (!row) return null;
  const canManage = can(actor.role, "cases.manage");
  const canReply = can(actor.role, "inbox.manage");
  const options = toOptions(rawOptions);
  const names = {
    users: new Map(options.members.map((m) => [m.id, m.name])),
    queues: new Map(options.queues.map((q) => [q.id, q.name])),
  };

  const timeline: CaseTimelineEntry[] = [
    ...row.messages.map(({ message: m, direction, isAnchor }) => {
      const capabilities = safeCapabilities(
        m.profile.providerKey,
        m.profile.networkType,
      );
      const replyUnavailable =
        direction !== "RECEIVED"
          ? "Sent messages aren't replied to."
          : !capabilities
            ? "This profile's network adapter isn't available."
            : m.profile.connectionStatus !== "CONNECTED"
              ? "Reconnect this profile to reply."
              : !capabilities.sendReply
                ? "This network doesn't support replies here."
                : !replyPostTypeFor(m.postType)
                  ? "This kind of message can't be replied to."
                  : null;
      return {
        kind: "message" as const,
        at: m.createdTime.toISOString(),
        id: m.id,
        direction,
        isAnchor,
        network: m.network,
        postType: m.postType,
        profileName: m.profile.name,
        text: m.text,
        title: m.title,
        fromName: m.fromName,
        fromScreenName: m.fromScreenName,
        fromProfilePicture: m.fromProfilePicture,
        permaLink: m.permaLink,
        visualMedia: readVisualMedia(m.visualMedia),
        sentByName: m.sentBy ? (m.sentBy.name ?? m.sentBy.email) : null,
        replyUnavailable,
      };
    }),
    ...row.comments.map((c) => ({
      kind: "comment" as const,
      at: c.createdAt.toISOString(),
      id: c.id,
      body: c.body,
      author: user(c.author),
    })),
    ...row.events.map((e) => ({
      kind: "event" as const,
      at: e.createdAt.toISOString(),
      id: e.id,
      type: e.type,
      actor: user(e.actor),
      byRule: e.byRule,
      summary: describeEvent(e, names),
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const tagIds = new Set(row.tags.map((t) => t.tag.id));
  return {
    detail: {
      ...toListItem({
        ...row,
        tags: [],
        messages: row.messages.filter((m) => m.isAnchor),
      }),
      group: row.group,
      tags: row.tags.map((t) => ({
        id: t.tag.id,
        text: t.tag.text,
        updatedBy: user(t.updatedBy),
        updatedTime: t.updatedTime.toISOString(),
      })),
      timeline,
      canManage,
      canReply,
    },
    options: {
      ...options,
      // Tags that may still be added: active, not on the case, and
      // allowed in the case's group.
      tags: rawOptions.tags
        .filter(
          (t) =>
            !tagIds.has(t.id) &&
            (!row.group ||
              t.anyGroup ||
              t.groups.some((g) => g.groupId === row.group!.id)),
        )
        .map((t) => ({ id: t.id, text: t.text })),
    },
  };
}

function toOptions(
  raw: Awaited<ReturnType<typeof listCaseOptions>>,
): CaseOptions {
  return {
    queues: raw.queues,
    tags: raw.tags.map((t) => ({ id: t.id, text: t.text })),
    members: raw.members.map((m) => ({
      ...user(m.user)!,
      role: m.role,
      canWork: canWorkCases(m.role),
    })),
    groups: raw.groups,
  };
}

/** Filter options for the Cases list. */
export async function getCaseOptions(
  workspaceId: string,
): Promise<CaseOptions> {
  return toOptions(await listCaseOptions(workspaceId));
}
