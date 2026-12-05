/** What the inbox API returns (JSON; dates are ISO strings). */
import type {
  CasePriority,
  CaseStatus,
  CaseType,
  ContentCategory,
  MessageActionType,
  Network,
  PostType,
} from "@/generated/prisma/enums";

export interface InboxVisualMedia {
  mediaUrl: string | null;
  mediaType: "PHOTO" | "VIDEO";
}

export interface InboxTag {
  id: string;
  text: string;
}

export interface InboxListItem {
  id: string;
  profileId: string;
  profileName: string;
  network: Network;
  postType: PostType;
  text: string | null;
  title: string | null;
  fromGuid: string | null;
  fromName: string | null;
  fromScreenName: string | null;
  fromProfilePicture: string | null;
  createdTime: string;
  languageCode: string | null;
  mediaCount: number;
  isReply: boolean;
  tags: InboxTag[];
  caseId: string | null;
  completed: boolean;
  replied: boolean;
}

export interface InboxPage {
  data: InboxListItem[];
  /** Present when there is a next page (the doc's paging.next_cursor). */
  paging?: { nextCursor: string };
}

export interface InboxThreadMessage {
  id: string;
  postType: PostType;
  text: string | null;
  fromName: string | null;
  fromScreenName: string | null;
  fromProfilePicture: string | null;
  createdTime: string;
  visualMedia: InboxVisualMedia[];
  /** The team member who sent it from the app, if any. */
  sentByName: string | null;
}

export interface InboxActionEntry {
  id: string;
  type: MessageActionType;
  actionTime: string;
  actorName: string | null;
}

export interface InboxFirstAction {
  key: string;
  type: "REPLY" | "TAG" | "LIKE" | "COMPLETE";
  actionTime: string;
  actorName: string | null;
  timeElapsed: number;
}

export interface InboxMessageDetailDto extends InboxThreadMessage {
  guid: string;
  network: Network;
  contentCategory: ContentCategory | null;
  title: string | null;
  permaLink: string | null;
  fromGuid: string | null;
  languageCode: string | null;
  hashtags: string[];
  clickthroughLink: { name?: string; long?: string; short?: string } | null;
  reviewRatings: { value: number; scale: number }[] | null;
  publishingPostId: string | null;
  profile: {
    id: string;
    name: string;
    nativeName: string | null;
    network: Network;
    connected: boolean;
  };
  tags: InboxTag[];
  case: {
    id: string;
    type: CaseType | null;
    priority: CasePriority;
    status: CaseStatus;
    createdTime: string;
    messageCount: number;
  } | null;
  ancestors: InboxThreadMessage[];
  replies: InboxThreadMessage[];
  actions: InboxActionEntry[];
  activity: {
    first: InboxFirstAction[];
    lastUpdate: string | null;
  };
  completed: boolean;
  liked: boolean;
  /** Tags that may be added to this message (active, allowed for its profile's groups). */
  availableTags: InboxTag[];
  can: {
    reply: boolean;
    like: boolean;
    tag: boolean;
    complete: boolean;
    case: boolean;
  };
  /** Why Reply is unavailable, when the user could otherwise act. */
  replyUnavailable: string | null;
}

export interface InboxCaseOption {
  id: string;
  type: CaseType | null;
  priority: CasePriority;
  status: CaseStatus;
  createdTime: string;
  messageCount: number;
  summary: string;
}
