/**
 * The contract every social network adapter implements. Nothing outside
 * src/providers talks to a network; services call these methods and store
 * the results. Adapters never touch the database.
 */
import type {
  ContentCategory,
  Network,
  PostType,
} from "@/generated/prisma/enums";
import type { RateLimitRule } from "@/lib/jobs/token-bucket";

export type { RateLimitRule };

/** The SocialProvider methods a network may or may not support. */
export const CAPABILITIES = [
  "connect",
  "refreshCredentials",
  "listProfiles",
  "publish",
  "uploadMedia",
  "fetchMessages",
  "sendReply",
  "likeMessage",
  "fetchProfileMetrics",
  "fetchPostMetrics",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

/** Which methods a network supports. The UI hides unsupported actions. */
export type Capabilities = Record<Capability, boolean>;

/** OAuth tokens. Stored encrypted (src/server/crypto); never sent to the browser. */
export interface ProviderCredentials {
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: Date | null;
}

/** A profile on a network, as the doc's Customer Profiles fields describe it. */
export interface ProviderProfile {
  network: Network;
  /** Doc: native_id. */
  nativeId: string;
  /** Doc: name. */
  name: string;
  /** Doc: native_name (user name, screen name, page URL…). */
  nativeName: string | null;
  /** Doc: network_metadata.address (Google My Business). */
  address?: string | null;
  /** Doc: network_metadata.store_code (Google My Business, Facebook). */
  storeCode?: string | null;
}

/** The connected profile a call is made for. */
export interface ProfileContext {
  network: Network;
  nativeId: string;
  name: string;
  nativeName: string | null;
  /** Decrypted credentials; null for providers that need none (Demo). */
  credentials: ProviderCredentials | null;
}

/**
 * One entry of the doc's visual_media field ("Array of media shared on the
 * message, e.g. photos and videos"), with the keys the doc's example shows
 * (media_url, media_type). The doc: "Media URLs returned for images or
 * videos in DMs are nonfunctional", so mediaUrl may be null.
 */
export interface ProviderVisualMedia {
  mediaUrl: string | null;
  mediaType: "PHOTO" | "VIDEO";
}

/** A message as the doc's Message Fields describe it. */
export interface ProviderMessage {
  /** Doc: guid. Unique per workspace. */
  guid: string;
  postType: PostType;
  contentCategory: ContentCategory | null;
  text: string | null;
  title: string | null;
  permaLink: string | null;
  fromGuid: string | null;
  fromName: string | null;
  fromScreenName: string | null;
  /** Doc: from.profile_picture — URL to the author's picture. */
  fromProfilePicture: string | null;
  createdTime: Date;
  /** Doc: language_code (ISO 639-1, "un" if unknown). */
  languageCode: string | null;
  hashtags: string[];
  /** Doc: clickthrough_link (name, long, short). */
  clickthroughLink: { name?: string; long?: string; short?: string } | null;
  /** Doc: review_ratings — list of rating value and scale. */
  reviewRatings: { value: number; scale: number }[] | null;
  isBoosted: boolean | null;
  pinterestBoardName: string | null;
  /** Doc: visual_media. */
  visualMedia: ProviderVisualMedia[];
  /** guid of the message this one replies to, if any. */
  parentGuid: string | null;
  /** True when the profile itself sent it (from.guid = profile_guid). */
  sentByProfile: boolean;
}

export interface MediaToUpload {
  filename: string;
  contentType: string;
  sizeBytes: number;
  mediaType: "PHOTO" | "VIDEO" | "DOCUMENT";
  /**
   * Reads the file from the media library. Lazy, so adapters that don't
   * need the bytes (the Demo provider) never download them.
   */
  readBytes(): Promise<Uint8Array>;
}

/** A library file a post wants to use, for per-network media checks. */
export interface MediaForValidation {
  mediaType: "PHOTO" | "VIDEO" | "DOCUMENT";
  contentType: string;
  sizeBytes: number;
  filename: string;
}

/** A problem a network has with a post's media. */
export interface MediaValidationIssue {
  /** Index into the media list, or null for the media as a whole. */
  mediaIndex: number | null;
  message: string;
}

export interface UploadedMedia {
  /** The network's id for the uploaded file. */
  nativeMediaId: string;
  expiresAt: Date | null;
}

/** One file on a post being published, in the post's order. */
export interface MediaToPublish extends UploadedMedia {
  mediaType: "PHOTO" | "VIDEO" | "DOCUMENT";
  /** Doc: media.facebook.tracking (Facebook videos only), else null. */
  facebookTracking: {
    universalVideoId: string | null;
    customLabels: string[];
  } | null;
}

/** What to publish for one profile (one PostDelivery). */
export interface DeliveryToPublish {
  /** The network's text override, or the post's text. */
  text: string | null;
  media: MediaToPublish[];
  /** UTC, whole minute. */
  scheduledTime: Date;
}

export interface DateRange {
  /** Inclusive, "YYYY-MM-DD". */
  start: string;
  /** Inclusive, "YYYY-MM-DD". */
  end: string;
}

/**
 * A breakdown metric's value (the doc's "*_by_*" keys, e.g.
 * lifetime_snapshot.followers_by_country): bucket → count. The doc names
 * these metrics but gives no value format, so this is the app's format.
 * Buckets (src/lib/metrics/demographics.ts): ISO 3166-1 alpha-2 country
 * codes; "City, CC"; "<F|M|U>.<age range>" for age and gender; "F" / "M" /
 * "U" for gender; job functions and seniorities as the network names them.
 */
export type MetricBreakdown = Record<string, number>;

/** A plain count or rate, or a breakdown. */
export type MetricValue = number | MetricBreakdown;

/** Metric values keyed by the doc's exact metric keys. */
export type MetricValues = Record<string, MetricValue>;

export interface DailyProfileMetrics {
  date: string;
  metrics: MetricValues;
}

export interface PostMetrics {
  guid: string;
  metrics: MetricValues;
}

export type ConnectStart =
  /** Send the user to the network's consent screen. */
  | { kind: "redirect"; url: string }
  /** No consent screen (Demo): call completeConnect right away. */
  | { kind: "immediate" };

export interface SocialProvider {
  /** Key stored on SocialProfile.providerKey, e.g. "demo". */
  readonly key: string;

  capabilities(network: Network): Capabilities;

  startConnect(input: {
    network: Network;
    redirectUri: string;
    state: string;
  }): Promise<ConnectStart>;

  completeConnect(input: {
    network: Network;
    /** OAuth code (real providers); a stable seed (Demo). */
    code: string;
    redirectUri: string;
  }): Promise<{
    credentials: ProviderCredentials | null;
    profiles: ProviderProfile[];
  }>;

  refreshCredentials(
    profile: ProfileContext,
  ): Promise<ProviderCredentials | null>;

  listProfiles(profile: ProfileContext): Promise<ProviderProfile[]>;

  publish(
    profile: ProfileContext,
    delivery: DeliveryToPublish,
  ): Promise<ProviderMessage>;

  uploadMedia(
    profile: ProfileContext,
    media: MediaToUpload,
  ): Promise<UploadedMedia>;

  /**
   * Per-network media rules (formats, sizes, counts, lengths), checked before
   * a post is scheduled. Optional: a real provider fills it in from that
   * network's official docs. Files are never transcoded, so a file that
   * breaks a rule must be replaced by the user. The Demo provider leaves it
   * out rather than invent limits.
   */
  validateMedia?(
    network: Network,
    media: MediaForValidation[],
  ): MediaValidationIssue[];

  /**
   * The network's rate limits, as token buckets, from that network's
   * official docs. Background jobs take one token per call (a publish takes
   * one plus one per file) and wait when a bucket is empty. Optional: no
   * method (the Demo provider) means no limits; limits are never invented.
   */
  rateLimits?(network: Network): RateLimitRule[];

  /** Messages created at or after `since` (and before `until`). */
  fetchMessages(
    profile: ProfileContext,
    since: Date,
    until: Date,
  ): Promise<ProviderMessage[]>;

  sendReply(
    profile: ProfileContext,
    reply: { parentGuid: string; parentPostType: PostType; text: string },
  ): Promise<ProviderMessage>;

  likeMessage(
    profile: ProfileContext,
    message: { guid: string; postType: PostType },
  ): Promise<void>;

  fetchProfileMetrics(
    profile: ProfileContext,
    range: DateRange,
  ): Promise<DailyProfileMetrics[]>;

  fetchPostMetrics(
    profile: ProfileContext,
    messages: { guid: string; postType: PostType; createdTime: Date }[],
  ): Promise<PostMetrics[]>;
}

/** How each capability is named in the UI. */
export const CAPABILITY_LABELS: Record<Capability, string> = {
  connect: "Connect",
  refreshCredentials: "Token refresh",
  listProfiles: "List profiles",
  publish: "Publish",
  uploadMedia: "Upload media",
  fetchMessages: "Inbox",
  sendReply: "Reply",
  likeMessage: "Like",
  fetchProfileMetrics: "Profile metrics",
  fetchPostMetrics: "Post metrics",
};

/** The capabilities worth listing to users (the rest are plumbing). */
export const USER_FACING_CAPABILITIES = [
  "publish",
  "fetchMessages",
  "sendReply",
  "likeMessage",
  "fetchProfileMetrics",
  "fetchPostMetrics",
] as const satisfies readonly Capability[];
