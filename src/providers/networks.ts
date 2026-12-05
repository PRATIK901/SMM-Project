/**
 * Facts about each network, taken from docs/reference/sprout-api-documentation.txt.
 * Safe for client and server. Tests compare these tables with the doc.
 */
import type { Network, PostType } from "@/generated/prisma/enums";

export const NETWORKS = [
  "TWITTER",
  "FACEBOOK",
  "INSTAGRAM",
  "LINKEDIN",
  "YOUTUBE",
  "PINTEREST",
  "TIKTOK",
  "GOOGLE_MY_BUSINESS",
  "WHATSAPP",
  "APPLE_APPSTORE",
  "GOOGLE_PLAYSTORE",
  "THREADS",
  "BLUESKY",
] as const satisfies readonly Network[];

/** Display names, as the doc names the networks. */
export const NETWORK_LABELS: Record<Network, string> = {
  TWITTER: "X",
  FACEBOOK: "Facebook",
  INSTAGRAM: "Instagram",
  LINKEDIN: "LinkedIn",
  YOUTUBE: "YouTube",
  PINTEREST: "Pinterest",
  TIKTOK: "TikTok",
  GOOGLE_MY_BUSINESS: "Google My Business",
  WHATSAPP: "WhatsApp",
  APPLE_APPSTORE: "Apple App Store",
  GOOGLE_PLAYSTORE: "Google Play Store",
  THREADS: "Threads",
  BLUESKY: "Bluesky",
};

/**
 * What kind of message a post type is, read from the doc's Post Types
 * descriptions (e.g. "X DM", "FB Comment on a Post", "Google Play Store
 * Review"). This is our own grouping for the inbox; the doc's post_category
 * values are not enumerated, so we don't fill post_category.
 */
export type MessageKind =
  | "POST" // published by the profile
  | "AD" // ad post
  | "COMMENT"
  | "DM"
  | "MENTION"
  | "REVIEW"
  | "REPLY" // the profile's reply to a review, or a Threads reply
  | "ALERT"; // e.g. X follower alert

export interface PostTypeInfo {
  network: Network;
  kind: MessageKind;
  /** The doc's description, from the Post Types table. */
  description: string;
}

/** The doc's Post Types table, one entry per post_type value. */
export const POST_TYPES: Record<PostType, PostTypeInfo> = {
  TWEET: { network: "TWITTER", kind: "POST", description: "Post" },
  RETWEET: { network: "TWITTER", kind: "POST", description: "Repost" },
  RETWEET_COMMENT: {
    network: "TWITTER",
    kind: "POST",
    description: "Repost Comment",
  },
  TWITTER_DIRECT_MESSAGE: {
    network: "TWITTER",
    kind: "DM",
    description: "X DM",
  },
  TWITTER_FOLLOWER_ALERT: {
    network: "TWITTER",
    kind: "ALERT",
    description: "X Follower Alert",
  },
  FACEBOOK_POST: {
    network: "FACEBOOK",
    kind: "POST",
    description:
      "Regular FB Post (may include ‘Organic Posts’ and Dynamic Ads)",
  },
  FBCR_COMMENT: {
    network: "FACEBOOK",
    kind: "COMMENT",
    description: "FB Comment on a Post",
  },
  FACEBOOK_AD: {
    network: "FACEBOOK",
    kind: "AD",
    description: "FB Ad Post (excluding Dynamic Ads)",
  },
  FACEBOOK_AD_COMMENT: {
    network: "FACEBOOK",
    kind: "COMMENT",
    description: "FB Comment on an Ad Post",
  },
  FACEBOOK_MESSENGER_PM: {
    network: "FACEBOOK",
    kind: "DM",
    description: "FB Messenger Private Message",
  },
  FACEBOOK_RATING: {
    network: "FACEBOOK",
    kind: "REVIEW",
    description: "FB Rating",
  },
  INSTAGRAM_MEDIA: {
    network: "INSTAGRAM",
    kind: "POST",
    description: "IG Media",
  },
  INSTAGRAM_MEDIA_CAPTION_MENTION: {
    network: "INSTAGRAM",
    kind: "MENTION",
    description: "IG Media Caption Mention",
  },
  INSTAGRAM_PHOTO_TAG: {
    network: "INSTAGRAM",
    kind: "MENTION",
    description: "IG Media Tag",
  },
  INSTAGRAM_DIRECT_MESSAGE: {
    network: "INSTAGRAM",
    kind: "DM",
    description: "IG DM",
  },
  INSTAGRAM_STORY: {
    network: "INSTAGRAM",
    kind: "POST",
    description: "IG Story",
  },
  INSTAGRAM_STORY_MENTION: {
    network: "INSTAGRAM",
    kind: "MENTION",
    description: "IG Story Mention",
  },
  INSTAGRAM_COMMENT_MENTION: {
    network: "INSTAGRAM",
    kind: "MENTION",
    description: "IG Comment Mention",
  },
  INSTAGRAM_GRAPH_COMMENT: {
    network: "INSTAGRAM",
    kind: "COMMENT",
    description: "IG Comment",
  },
  FB_INSTAGRAM_AD_POST: {
    network: "INSTAGRAM",
    kind: "AD",
    description: "IG Ad Post",
  },
  FB_INSTAGRAM_AD_COMMENT: {
    network: "INSTAGRAM",
    kind: "COMMENT",
    description: "IG Comment on an Ad Post",
  },
  TIKTOK_VIDEO: {
    network: "TIKTOK",
    kind: "POST",
    description: "Tiktok Video",
  },
  TIKTOK_VIDEO_COMMENT: {
    network: "TIKTOK",
    kind: "COMMENT",
    description: "Tiktok comment on a Video",
  },
  TIKTOK_AD: { network: "TIKTOK", kind: "AD", description: "Tiktok Ad Post" },
  TIKTOK_AD_COMMENT: {
    network: "TIKTOK",
    kind: "COMMENT",
    description: "Tiktok comment on an Ad Post",
  },
  TIKTOK_POST_MENTION: {
    network: "TIKTOK",
    kind: "MENTION",
    description: "Tiktok Post Mention",
  },
  TIKTOK_COMMENT_MENTION: {
    network: "TIKTOK",
    kind: "MENTION",
    description: "Tiktok Comment Mention",
  },
  PINTEREST_PIN: {
    network: "PINTEREST",
    kind: "POST",
    description: "Pinterest Pin",
  },
  PINTEREST_REPIN: {
    network: "PINTEREST",
    kind: "POST",
    description: "Pinterest Repin",
  },
  APPLE_APPSTORE_REVIEW: {
    network: "APPLE_APPSTORE",
    kind: "REVIEW",
    description: "Apple App Store Review",
  },
  APPLE_APPSTORE_REVIEW_REPLY: {
    network: "APPLE_APPSTORE",
    kind: "REPLY",
    description: "Apple App Store Reply to Review",
  },
  BLUESKY_POST: {
    network: "BLUESKY",
    kind: "POST",
    description: "Bluesky Post",
  },
  GOOGLE_MY_BUSINESS_REVIEW: {
    network: "GOOGLE_MY_BUSINESS",
    kind: "REVIEW",
    description: "Google My Business (GMB) Review",
  },
  GOOGLE_MY_BUSINESS_REVIEW_REPLY: {
    network: "GOOGLE_MY_BUSINESS",
    kind: "REPLY",
    description: "Google My Business (GMB) Reply to Review",
  },
  GOOGLE_MY_BUSINESS_POST: {
    network: "GOOGLE_MY_BUSINESS",
    kind: "POST",
    description: "Google My Business Public Post",
  },
  GOOGLE_PLAYSTORE_REVIEW: {
    network: "GOOGLE_PLAYSTORE",
    kind: "REVIEW",
    description: "Google Play Store Review",
  },
  GOOGLE_PLAYSTORE_REVIEW_REPLY: {
    network: "GOOGLE_PLAYSTORE",
    kind: "REPLY",
    description: "Google Play Store Reply to Review",
  },
  LINKEDIN_COMPANY_COMMENT: {
    network: "LINKEDIN",
    kind: "COMMENT",
    description: "LinkedIn Company Comment",
  },
  LINKEDIN_COMPANY_UPDATE: {
    network: "LINKEDIN",
    kind: "POST",
    description: "LinkedIn Company Update",
  },
  LINKEDIN_PERSONAL_POST: {
    network: "LINKEDIN",
    kind: "POST",
    description: "LinkedIn Personal Post",
  },
  THREADS_POST: {
    network: "THREADS",
    kind: "POST",
    description: "Threads Post",
  },
  THREADS_REPLY: {
    network: "THREADS",
    kind: "REPLY",
    description: "Threads Reply",
  },
  WHATSAPP_DIRECT_MESSAGE: {
    network: "WHATSAPP",
    kind: "DM",
    description: "Whatsapp Message",
  },
  YOUTUBE_VIDEO: {
    network: "YOUTUBE",
    kind: "POST",
    description: "Youtube Video",
  },
  YOUTUBE_COMMENT: {
    network: "YOUTUBE",
    kind: "COMMENT",
    description: "Youtube Comment",
  },
  YOUTUBE_POST: {
    network: "YOUTUBE",
    kind: "POST",
    description: "Youtube Post",
  },
};

export function postTypesFor(network: Network, kind?: MessageKind): PostType[] {
  return (Object.keys(POST_TYPES) as PostType[]).filter(
    (type) =>
      POST_TYPES[type].network === network &&
      (kind === undefined || POST_TYPES[type].kind === kind),
  );
}

/**
 * The post type a reply to `inbound` gets. Only pairs the Post Types table
 * supports: DMs are answered with the same DM type, comments with a comment
 * of the same type, reviews with the network's "Reply to Review" type and
 * Threads replies with a Threads reply. Anything else (mentions, ratings,
 * alerts, posts) has no reply type in the doc, so it can't be replied to.
 */
export function replyPostTypeFor(inbound: PostType): PostType | null {
  const info = POST_TYPES[inbound];
  switch (info.kind) {
    case "DM":
    case "COMMENT":
      return inbound;
    case "REVIEW": {
      const reply = postTypesFor(info.network, "REPLY")[0];
      return reply ?? null;
    }
    case "REPLY":
      return info.network === "THREADS" ? inbound : null;
    default:
      return null;
  }
}

/**
 * Doc, Publishing Post Endpoints → Limitations: "Supports the following
 * profile types: Instagram Business and Creator, Facebook Pages, Threads, X,
 * LinkedIn Pages and Personal, YouTube, TikTok, Pinterest, and Google My
 * Business".
 */
export const PUBLISHING_NETWORKS: readonly Network[] = [
  "INSTAGRAM",
  "FACEBOOK",
  "THREADS",
  "TWITTER",
  "LINKEDIN",
  "YOUTUBE",
  "TIKTOK",
  "PINTEREST",
  "GOOGLE_MY_BUSINESS",
];

/** Optional message fields and the networks the doc's Message Fields table lists for each. */
export const MESSAGE_FIELD_NETWORKS = {
  content_category: [
    "TWITTER",
    "FACEBOOK",
    "INSTAGRAM",
    "LINKEDIN",
    "YOUTUBE",
    "PINTEREST",
    "TIKTOK",
    "GOOGLE_MY_BUSINESS",
    "WHATSAPP",
    "THREADS",
    "BLUESKY",
  ],
  "from.name": [
    "TWITTER",
    "FACEBOOK",
    "INSTAGRAM",
    "LINKEDIN",
    "YOUTUBE",
    "PINTEREST",
    "GOOGLE_MY_BUSINESS",
    "WHATSAPP",
    "APPLE_APPSTORE",
    "GOOGLE_PLAYSTORE",
    "THREADS",
    "BLUESKY",
  ],
  "from.profile_picture": [
    "TWITTER",
    "FACEBOOK",
    "INSTAGRAM",
    "LINKEDIN",
    "YOUTUBE",
    "PINTEREST",
    "GOOGLE_MY_BUSINESS",
    "WHATSAPP",
    "APPLE_APPSTORE",
    "GOOGLE_PLAYSTORE",
    "THREADS",
    "BLUESKY",
  ],
  visual_media: [
    "TWITTER",
    "FACEBOOK",
    "INSTAGRAM",
    "LINKEDIN",
    "YOUTUBE",
    "PINTEREST",
    "TIKTOK",
    "GOOGLE_MY_BUSINESS",
    "WHATSAPP",
    "APPLE_APPSTORE",
    "GOOGLE_PLAYSTORE",
    "THREADS",
    "BLUESKY",
  ],
  "from.screen_name": [
    "TWITTER",
    "INSTAGRAM",
    "PINTEREST",
    "TIKTOK",
    "WHATSAPP",
    "THREADS",
    "BLUESKY",
  ],
  text: [
    "TWITTER",
    "FACEBOOK",
    "INSTAGRAM",
    "LINKEDIN",
    "YOUTUBE",
    "TIKTOK",
    "GOOGLE_MY_BUSINESS",
    "WHATSAPP",
    "APPLE_APPSTORE",
    "GOOGLE_PLAYSTORE",
    "THREADS",
    "BLUESKY",
  ],
  title: ["TWITTER", "FACEBOOK", "LINKEDIN", "YOUTUBE", "WHATSAPP"],
  clickthrough_link: [
    "TWITTER",
    "FACEBOOK",
    "LINKEDIN",
    "PINTEREST",
    "GOOGLE_MY_BUSINESS",
    "WHATSAPP",
    "BLUESKY",
  ],
  hashtags: ["TWITTER", "FACEBOOK", "INSTAGRAM", "THREADS"],
  "pinterest.board_name": ["PINTEREST"],
  is_boosted: ["FACEBOOK", "TIKTOK"],
  review_ratings: [
    "FACEBOOK",
    "APPLE_APPSTORE",
    "GOOGLE_MY_BUSINESS",
    "GOOGLE_PLAYSTORE",
  ],
} as const satisfies Record<string, readonly Network[]>;

export type MessageField = keyof typeof MESSAGE_FIELD_NETWORKS;

export function hasMessageField(network: Network, field: MessageField) {
  return (MESSAGE_FIELD_NETWORKS[field] as readonly Network[]).includes(
    network,
  );
}

/**
 * Doc, Customer Profiles → network_metadata: "address available for Google
 * My Business, Yelp, Tripadvisor. store_code available for Google My
 * Business and Facebook locations."
 */
export const PROFILE_METADATA_NETWORKS = {
  address: ["GOOGLE_MY_BUSINESS"],
  store_code: ["GOOGLE_MY_BUSINESS", "FACEBOOK"],
} as const satisfies Record<string, readonly Network[]>;

/**
 * Doc (Messages, Analytics): "all data retrieved for Google My Business
 * POST_TYPES will be limited to the last 30 days." Message history for
 * these networks is never fetched further back than this.
 */
export const MESSAGE_HISTORY_LIMIT_DAYS: Partial<Record<Network, number>> = {
  GOOGLE_MY_BUSINESS: 30,
};
