/** JSON shapes for the Cases pages and API. Safe for client and server. */
import type {
  CaseEventType,
  CaseMessageDirection,
  CasePriority,
  CaseStatus,
  CaseType,
  MembershipRole,
  Network,
  PostType,
} from "@/generated/prisma/enums";
import type { InboxVisualMedia } from "@/lib/inbox/types";

export interface CaseUser {
  id: string;
  name: string;
}

export interface CaseListItem {
  id: string;
  /** The anchor message: who wrote it and its text. */
  title: string;
  from: string | null;
  network: Network | null;
  postType: PostType | null;
  type: CaseType | null;
  priority: CasePriority;
  status: CaseStatus;
  queue: { id: string; name: string } | null;
  assignees: CaseUser[];
  /** "rule" = the queue's round-robin rule. */
  assignedBy: CaseUser | "rule" | null;
  createdBy: CaseUser | null;
  tags: { id: string; text: string }[];
  createdTime: string;
  updatedTime: string;
  latestActivityTime: string;
  lastClosedTime: string | null;
  messageCount: number;
  commentCount: number;
}

export interface CasePage {
  data: CaseListItem[];
  paging?: { nextCursor: string };
}

export interface CaseTimelineMessage {
  kind: "message";
  at: string;
  id: string;
  direction: CaseMessageDirection;
  isAnchor: boolean;
  network: Network;
  postType: PostType;
  profileName: string;
  text: string | null;
  title: string | null;
  fromName: string | null;
  fromScreenName: string | null;
  fromProfilePicture: string | null;
  permaLink: string | null;
  visualMedia: InboxVisualMedia[];
  sentByName: string | null;
  /** Why it can't be replied to from here; null = it can. */
  replyUnavailable: string | null;
}

export interface CaseTimelineComment {
  kind: "comment";
  at: string;
  id: string;
  body: string;
  author: CaseUser | null;
}

export interface CaseTimelineEvent {
  kind: "event";
  at: string;
  id: string;
  type: CaseEventType;
  /** null with byRule = the queue's round-robin rule. */
  actor: CaseUser | null;
  byRule: boolean;
  /** Plain-language description of the change. */
  summary: string;
}

export type CaseTimelineEntry =
  CaseTimelineMessage | CaseTimelineComment | CaseTimelineEvent;

export interface CaseTagEntry {
  id: string;
  text: string;
  /** The doc's tags[].updated_by and updated_time. */
  updatedBy: CaseUser | null;
  updatedTime: string;
}

export interface CaseDetailDto extends Omit<CaseListItem, "tags"> {
  group: { id: string; name: string } | null;
  tags: CaseTagEntry[];
  timeline: CaseTimelineEntry[];
  canManage: boolean;
  canReply: boolean;
}

export interface CaseOptions {
  queues: { id: string; name: string; autoAssign: boolean }[];
  tags: { id: string; text: string }[];
  members: (CaseUser & { role: MembershipRole; canWork: boolean })[];
  groups: { id: string; name: string }[];
}
