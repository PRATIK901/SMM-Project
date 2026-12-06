/**
 * The ListeningSource interface: where a topic's public social messages
 * come from. The reference doc describes Listening data (message fields,
 * metrics, dimensions) but not a source of public posts, so only the Demo
 * source exists. A real one is written only once its official API docs
 * are in the repo (CLAUDE.md rule 2), and it must return the same shape.
 *
 * Sources never touch the database. The listening service
 * (src/server/services/listening/collect.ts) calls them, keeps public
 * messages that match the topic's query, assigns themes and stores them.
 */
import type {
  ContentCategory,
  ListeningKeywordMode,
  ListeningNetwork,
  Sentiment,
} from "@/generated/prisma/enums";

/** One of the workspace's connected profiles on a listening network. */
export interface ListeningConnectedProfile {
  /** This app's profile id (the doc's `profile` filter value). */
  id: string;
  network: ListeningNetwork;
  name: string;
  nativeId: string;
}

export interface ListeningCollectRequest {
  /** Stable id of the topic (sources may use it to page or seed). */
  topicId: string;
  keywords: readonly string[];
  keywordMode: ListeningKeywordMode;
  excludeTerms: readonly string[];
  /** Networks to collect; never empty (the service fills in all). */
  networks: readonly ListeningNetwork[];
  /** Extra terms the topic cares about (its theme keywords). Optional hint. */
  relatedTerms: readonly string[];
  /** "Connected Profile Data": messages from these profiles belong too. */
  connectedProfiles: readonly ListeningConnectedProfile[];
  /** Window: since inclusive, until exclusive. */
  since: Date;
  until: Date;
}

/** Doc: visual_media entries (`media_url`, `media_type`). */
export interface ListeningVisualMedia {
  mediaUrl: string;
  mediaType: "PHOTO" | "VIDEO";
}

/**
 * A message in the doc's "Listening Message Fields" (camelCase here). Fill
 * only the fields the doc lists for the message's network; leave the rest
 * null or empty. Metric fields use the doc's Topic Metrics keys.
 */
export interface ListeningSourceMessage {
  /** Stable, unique per network: used to de-duplicate. */
  guid: string;
  network: ListeningNetwork;
  /** Set when the message is from one of the request's connected profiles. */
  customerProfileId: string | null;
  contentCategory: ContentCategory | null;
  createdTime: Date;
  text: string | null;
  title: string | null;
  permaLink: string | null;
  profileGuid: string | null;
  fromGuid: string | null;
  fromName: string | null;
  fromScreenName: string | null;
  fromProfilePicture: string | null;
  fromProfileUrl: string | null;
  fromFollowersCount: number | null;
  hashtags: string[];
  visualMedia: ListeningVisualMedia[];
  sentiment: Sentiment | null;
  /** Between 1 and -1. */
  sentimentRaw: number | null;
  language: string | null;
  locationCity: string | null;
  locationProvince: string | null;
  locationCountry: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  parentMessageId: string | null;
  explicitLabel: boolean | null;
  explicitProbability: number | null;
  mentions: string[];
  emoticons: string[];
  keywords: string[];
  relatedWords: string[];
  /** The doc's distribution_type; its values are the source's own. */
  distributionType: string | null;
  /** A Bluesky repost (left out of volume unless the request scales with reposts). */
  isRepost: boolean;
  engagements: number | null;
  likes: number | null;
  replies: number | null;
  sharesCount: number | null;
  quoteCount: number | null;
  reshareCount: number | null;
  repostCount: number | null;
  impressions: number | null;
}

export interface ListeningSource {
  /** Stored nowhere yet: there is one source per deployment. */
  key: string;
  label: string;
  /** How many days back a new topic is filled. */
  backfillDays: number;
  /**
   * Messages in [since, until) for the topic's query and connected
   * profiles. May return messages that don't match the query; the service
   * keeps only matching public ones.
   */
  collect(request: ListeningCollectRequest): Promise<ListeningSourceMessage[]>;
}
