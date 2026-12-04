/**
 * Metric catalog, per network: every owned-profile metric and post metric with
 * its key, label and availability, plus the calculated metric formulas.
 *
 * GENERATED from docs/reference/sprout-api-documentation.txt
 * ("Metrics and Fields") by scripts/generate-metrics-catalog.ts — do not edit
 * by hand. tests/unit/metrics-catalog.test.ts fails if it drifts from the doc.
 *
 * Copied exactly, with two exceptions so no vendor branding reaches the UI
 * (CLAUDE.md): the vendor-named "link in bio" label is renamed, and the doc's
 * vendor "default" marker before a formula becomes `isDefault: true`.
 * See tests/helpers/reference-branding.ts.
 *
 * Notes kept from the doc as-is:
 * - Some networks list the same key twice under different labels.
 * - "Pinterest: Calculated Post Metrics" is derived from owned profile metrics.
 * - Facebook impressions metrics were deprecated by Meta on 2025-11-15; from
 *   2025-01-01 the doc says impressions represent views.
 */
import type { Network } from "@/generated/prisma/enums";

export type MetricAvailability =
  "General Availability" | "Premium Analytics Required";

export interface MetricDefinition {
  /** Exact metric key, e.g. "lifetime.impressions". */
  key: string;
  label: string;
  availability: MetricAvailability;
}

export interface CalculatedMetric {
  /** Left-hand side of the formula, e.g. "Engagement Rate (per Follower)". */
  name: string;
  /** The formula line exactly as in the doc, minus its "default" marker. */
  formula: string;
  /** The doc marks this as the default definition of the metric. */
  isDefault: boolean;
}

export interface NetworkMetricCatalog {
  network: Network;
  profileMetrics: readonly MetricDefinition[];
  postMetrics: readonly MetricDefinition[];
  calculatedProfileMetrics: readonly CalculatedMetric[];
  calculatedPostMetrics: readonly CalculatedMetric[];
}

/** Networks the doc defines metrics for. Others have no metrics yet. */
export const METRIC_CATALOG = {
  // Doc sections:
  //   "X: Owned Profile Metrics"
  //   "X: Calculated Profile Metrics"
  //   "X: Post Metrics"
  //   "X: Calculated Post Metrics"
  TWITTER: {
    network: "TWITTER",
    profileMetrics: [
      {
        key: "lifetime_snapshot.followers_count",
        label: "Followers",
        availability: "General Availability",
      },
      {
        key: "net_follower_growth",
        label: "Net Follower Growth",
        availability: "General Availability",
      },
      {
        key: "impressions",
        label: "Impressions",
        availability: "General Availability",
      },
      {
        key: "post_media_views",
        label: "Media Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views",
        label: "Video Views",
        availability: "General Availability",
      },
      {
        key: "reactions",
        label: "Reactions",
        availability: "General Availability",
      },
      { key: "likes", label: "Likes", availability: "General Availability" },
      {
        key: "comments_count",
        label: "@Replies",
        availability: "General Availability",
      },
      {
        key: "shares_count",
        label: "Reposts",
        availability: "General Availability",
      },
      {
        key: "post_content_clicks",
        label: "Post Clicks (All)",
        availability: "General Availability",
      },
      {
        key: "post_link_clicks",
        label: "Post Link Clicks",
        availability: "General Availability",
      },
      {
        key: "post_content_clicks_other",
        label: "Other Post Clicks",
        availability: "General Availability",
      },
      {
        key: "post_media_clicks",
        label: "Post Media Clicks",
        availability: "Premium Analytics Required",
      },
      {
        key: "post_hashtag_clicks",
        label: "Post Hashtag Clicks",
        availability: "Premium Analytics Required",
      },
      {
        key: "post_detail_expand_clicks",
        label: "Post Detail Expand Clicks",
        availability: "Premium Analytics Required",
      },
      {
        key: "post_profile_clicks",
        label: "Profile Clicks",
        availability: "Premium Analytics Required",
      },
      {
        key: "engagements_other",
        label: "Other Engagements",
        availability: "General Availability",
      },
      {
        key: "post_app_engagements",
        label: "App Engagements",
        availability: "Premium Analytics Required",
      },
      {
        key: "post_app_installs",
        label: "App Install Attempts",
        availability: "Premium Analytics Required",
      },
      {
        key: "post_app_opens",
        label: "App Opens",
        availability: "Premium Analytics Required",
      },
      {
        key: "posts_sent_count",
        label: "Posts Sent Count",
        availability: "General Availability",
      },
      {
        key: "posts_sent_by_post_type",
        label: "Posts Sent By Post Type",
        availability: "General Availability",
      },
      {
        key: "posts_sent_by_content_type",
        label: "Posts Sent By Content Type",
        availability: "General Availability",
      },
    ],
    postMetrics: [
      {
        key: "lifetime.impressions",
        label: "Impressions",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_media_views",
        label: "Media Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views",
        label: "Video Views",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions",
        label: "Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.likes",
        label: "Likes",
        availability: "General Availability",
      },
      {
        key: "lifetime.comments_count",
        label: "@Replies",
        availability: "General Availability",
      },
      {
        key: "lifetime.shares_count",
        label: "Reposts",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_content_clicks",
        label: "Post Clicks (All)",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_link_clicks",
        label: "Post Link Clicks",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_content_clicks_other",
        label: "Other Post Clicks",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_media_clicks",
        label: "Post Media Clicks",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.post_hashtag_clicks",
        label: "Post Hashtag Clicks",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.post_detail_expand_clicks",
        label: "Post Detail Expand Clicks",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.post_profile_clicks",
        label: "Profile Clicks",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.engagements_other",
        label: "Other Engagements",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_followers_gained",
        label: "Follows from Posts",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.post_followers_lost",
        label: "Unfollows from Posts",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.post_app_engagements",
        label: "App Engagements",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.post_app_installs",
        label: "App Install Attempts",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.post_app_opens",
        label: "App Opens",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_positive_count",
        label: "Positive Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_negative_count",
        label: "Negative Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_neutral_count",
        label: "Neutral Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_unclassified_count",
        label: "Unclassified Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.net_sentiment_score",
        label: "Net Sentiment Score",
        availability: "Premium Analytics Required",
      },
    ],
    calculatedProfileMetrics: [
      {
        name: "Followers",
        formula:
          "Followers = the last available lifetime_snapshot.followers_countmetric",
        isDefault: false,
      },
      {
        name: "Engagements",
        formula:
          "Engagements = Likes + @Replies + Reposts + Post Link Clicks + Other Post Clicks + Other Engagements",
        isDefault: true,
      },
      {
        name: "Engagement Rate (per Follower)",
        formula: "Engagement Rate (per Follower) = Engagements / Followers",
        isDefault: false,
      },
      {
        name: "Engagement Rate (per Impression)",
        formula: "Engagement Rate (per Impression) = Engagements / Impressions",
        isDefault: false,
      },
      {
        name: "Click-Through Rate",
        formula: "Click-Through Rate = Post Link Clicks / Impressions",
        isDefault: false,
      },
    ],
    calculatedPostMetrics: [
      {
        name: "Engagements",
        formula:
          "Engagements = Likes + @Replies + Reposts + Post Link Clicks + Other Post Clicks + Other Engagements",
        isDefault: true,
      },
      {
        name: "Engagement Rate (per Follower)",
        formula: "Engagement Rate (per Follower) = Engagements / Followers",
        isDefault: false,
      },
      {
        name: "Engagement Rate (per Impression)",
        formula: "Engagement Rate (per Impression) = Engagements / Impressions",
        isDefault: false,
      },
      {
        name: "Click-Through Rate",
        formula: "Click-Through Rate = Post Link Clicks / Impressions",
        isDefault: false,
      },
    ],
  },

  // Doc sections:
  //   "Facebook: Owned Profile Metrics"
  //   "Facebook: Calculated Profile Metrics"
  //   "Facebook: Post Metrics"
  //   "Facebook: Calculated Post Metrics"
  FACEBOOK: {
    network: "FACEBOOK",
    profileMetrics: [
      {
        key: "lifetime_snapshot.followers_count",
        label: "Followers",
        availability: "General Availability",
      },
      {
        key: "net_follower_growth",
        label: "Net Follower Growth",
        availability: "General Availability",
      },
      {
        key: "followers_gained",
        label: "Followers Gained",
        availability: "General Availability",
      },
      {
        key: "followers_lost",
        label: "Page Unlikes",
        availability: "General Availability",
      },
      {
        key: "impressions",
        label: "Total Impressions",
        availability: "General Availability",
      },
      {
        key: "impressions_organic",
        label: "Organic Impressions",
        availability: "General Availability",
      },
      {
        key: "impressions_paid",
        label: "Paid Impressions",
        availability: "General Availability",
      },
      {
        key: "impressions_unique",
        label: "Reach",
        availability: "General Availability",
      },
      {
        key: "reactions",
        label: "Reactions",
        availability: "General Availability",
      },
      {
        key: "comments_count",
        label: "Comments",
        availability: "General Availability",
      },
      {
        key: "shares_count",
        label: "Shares",
        availability: "General Availability",
      },
      {
        key: "post_link_clicks",
        label: "Post Link Clicks",
        availability: "General Availability",
      },
      {
        key: "post_content_clicks_other",
        label: "Other Post Clicks",
        availability: "General Availability",
      },
      {
        key: "profile_actions",
        label: "Page Actions",
        availability: "General Availability",
      },
      {
        key: "post_engagements",
        label: "Post Engagements",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views",
        label: "Video Views",
        availability: "General Availability",
      },
      {
        key: "video_views_organic",
        label: "Organic Video Views",
        availability: "General Availability",
      },
      {
        key: "video_views_paid",
        label: "Paid Video Views",
        availability: "General Availability",
      },
      {
        key: "video_views_autoplay",
        label: "Autoplay Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_click_to_play",
        label: "Click to Play Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_repeat",
        label: "Replayed Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_view_time",
        label: "Video View Time",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_30s_complete",
        label: "Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_30s_complete_organic",
        label: "Organic Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_30s_complete_paid",
        label: "Paid Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_30s_complete_autoplay",
        label: "Autoplay Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_30s_complete_click_to_play",
        label: "Click to Play Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_30s_complete_repeat",
        label: "Replayed Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_30s_complete_unique",
        label: "Unique Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_partial",
        label: "Partial Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_partial_organic",
        label: "Organic Partial Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_partial_paid",
        label: "Paid Partial Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_partial_autoplay",
        label: "Autoplay Partial Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_partial_click_to_play",
        label: "Click to Play Partial Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "video_views_partial_repeat",
        label: "Replayed Partial Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "posts_sent_count",
        label: "Posts Sent Count",
        availability: "General Availability",
      },
      {
        key: "posts_sent_by_post_type",
        label: "Posts Sent By Post Type",
        availability: "General Availability",
      },
      {
        key: "posts_sent_by_content_type",
        label: "Posts Sent By Content Type",
        availability: "General Availability",
      },
    ],
    postMetrics: [
      {
        key: "lifetime.impressions",
        label: "Impressions",
        availability: "General Availability",
      },
      {
        key: "lifetime.impressions_organic",
        label: "Organic Impressions",
        availability: "General Availability",
      },
      {
        key: "lifetime.impressions_viral",
        label: "Viral Impressions",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.impressions_nonviral",
        label: "Non-viral Impressions",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.impressions_paid",
        label: "Paid Impressions",
        availability: "General Availability",
      },
      {
        key: "lifetime.impressions_follower",
        label: "Fan Impressions",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.impressions_nonfollower",
        label: "Non-fan Impressions",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.impressions_unique",
        label: "Reach",
        availability: "General Availability",
      },
      {
        key: "lifetime.impressions_follower_unique",
        label: "Fan Reach",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.reactions",
        label: "Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.likes",
        label: "Likes",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions_love",
        label: "Love Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions_haha",
        label: "Haha Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions_wow",
        label: "Wow Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions_sad",
        label: "Sad Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions_angry",
        label: "Angry Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.comments_count",
        label: "Comments",
        availability: "General Availability",
      },
      {
        key: "lifetime.shares_count",
        label: "Shares",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_shares_count",
        label: "Post Shares",
        availability: "General Availability",
      },
      {
        key: "lifetime.question_answers",
        label: "Answers",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.post_content_clicks",
        label: "Post Clicks (All)",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_link_clicks",
        label: "Post Link Clicks",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_photo_view_clicks",
        label: "Post Photo View Clicks",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_video_play_clicks",
        label: "Post Video Play Clicks",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_content_clicks_other",
        label: "Other Post Clicks",
        availability: "General Availability",
      },
      {
        key: "video_length",
        label: "Video Length",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views",
        label: "Video Views",
        availability: "General Availability",
      },
      {
        key: "lifetime.video_views_organic",
        label: "Organic Video Views",
        availability: "General Availability",
      },
      {
        key: "lifetime.video_views_paid",
        label: "Paid Video Views",
        availability: "General Availability",
      },
      {
        key: "lifetime.video_views_autoplay",
        label: "Autoplay Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_click_to_play",
        label: "Click to Play Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_sound_on",
        label: "Sound on Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_sound_off",
        label: "Sound off Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_partial",
        label: "Partial Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_partial_organic",
        label: "Organic Partial Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_partial_paid",
        label: "Paid Partial Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_partial_autoplay",
        label: "Autoplay Partial Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_partial_click_to_play",
        label: "Click to Play Partial Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_30s_complete",
        label: "Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_30s_complete_organic",
        label: "Organic Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_30s_complete_paid",
        label: "Paid Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_30s_complete_autoplay",
        label: "Autoplay Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_30s_complete_click_to_play",
        label: "Click to Play Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_p95",
        label: "95% Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_p95_organic",
        label: "Organic 95% Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_p95_paid",
        label: "Paid 95% Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.reels_unique_session_plays",
        label: "Reels Unique Session Plays",
        availability: "General Availability",
      },
      {
        key: "lifetime.video_views_30s_complete_unique",
        label: "Unique Full Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_p95_organic_unique",
        label: "Unique Organic 95% Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views_p95_paid_unique",
        label: "Unique Paid 95% Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_view_time_per_view",
        label: "Average Video Time Watched",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_view_time",
        label: "Video View Time",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_view_time_organic",
        label: "Organic Video View Time",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_view_time_paid",
        label: "Paid Video View Time",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_ad_break_impressions",
        label: "Video Ad Break Ad Impressions",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_ad_break_earnings",
        label: "Video Ad Break Ad Earnings",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_ad_break_cost_per_impression",
        label: "Video Ad Break Ad Cost per Impression (CPM)",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_positive_count",
        label: "Positive Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_negative_count",
        label: "Negative Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_neutral_count",
        label: "Neutral Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_unclassified_count",
        label: "Unclassified Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.net_sentiment_score",
        label: "Net Sentiment Score",
        availability: "Premium Analytics Required",
      },
    ],
    calculatedProfileMetrics: [
      {
        name: "Fans",
        formula:
          "Fans = the last available lifetime_snapshot.followers_countmetric",
        isDefault: false,
      },
      {
        name: "Engagements",
        formula:
          "Engagements = Reactions + Comments + Shares + Post Link Clicks + Other Post Clicks",
        isDefault: true,
      },
      {
        name: "Engagement Rate (per Follower)",
        formula: "Engagement Rate (per Follower) = Engagements / Followers",
        isDefault: false,
      },
      {
        name: "Engagement Rate (per Impression)",
        formula: "Engagement Rate (per Impression) = Engagements / Impressions",
        isDefault: false,
      },
      {
        name: "Click-Through Rate",
        formula: "Click-Through Rate = Post Link Clicks / Impressions",
        isDefault: false,
      },
    ],
    calculatedPostMetrics: [
      {
        name: "Engagements",
        formula:
          "Engagements = Reactions + Comments + Shares + Post Link Clicks + Other Post Clicks",
        isDefault: true,
      },
      {
        name: "Engagement Rate (per Follower)",
        formula: "Engagement Rate (per Follower) = Engagements / Followers",
        isDefault: false,
      },
      {
        name: "Engagement Rate (per Impression)",
        formula: "Engagement Rate (per Impression) = Engagements / Impressions",
        isDefault: false,
      },
      {
        name: "Engagement Rate (per Reach)",
        formula: "Engagement Rate (per Reach) = Engagements / Reach",
        isDefault: false,
      },
      {
        name: "Click-Through Rate",
        formula: "Click-Through Rate = Post Link Clicks / Impressions",
        isDefault: false,
      },
    ],
  },

  // Doc sections:
  //   "Instagram: Owned Profile Metrics"
  //   "Instagram: Calculated Profile Metrics"
  //   "Instagram: Post Metrics"
  //   "Instagram: Calculated Post Metrics"
  INSTAGRAM: {
    network: "INSTAGRAM",
    profileMetrics: [
      {
        key: "lifetime_snapshot.followers_count",
        label: "Followers",
        availability: "General Availability",
      },
      {
        key: "lifetime_snapshot.followers_by_age_gender",
        label: "Followers By Age Gender",
        availability: "General Availability",
      },
      {
        key: "lifetime_snapshot.followers_by_city",
        label: "Followers By City",
        availability: "General Availability",
      },
      {
        key: "lifetime_snapshot.followers_by_country",
        label: "Followers By Country",
        availability: "General Availability",
      },
      {
        key: "net_follower_growth",
        label: "Net Follower Growth",
        availability: "General Availability",
      },
      {
        key: "followers_gained",
        label: "Followers Gained",
        availability: "General Availability",
      },
      {
        key: "followers_lost",
        label: "Followers Lost",
        availability: "General Availability",
      },
      {
        key: "lifetime_snapshot.following_count",
        label: "Following",
        availability: "General Availability",
      },
      {
        key: "net_following_growth",
        label: "Net Following Growth",
        availability: "General Availability",
      },
      {
        key: "impressions",
        label: "Views",
        availability: "General Availability",
      },
      {
        key: "impressions_paid",
        label: "Paid Views",
        availability: "General Availability",
      },
      {
        key: "impressions_organic",
        label: "Organic Views",
        availability: "General Availability",
      },
      {
        key: "impressions_total",
        label: "Total Views",
        availability: "General Availability",
      },
      {
        key: "impressions_unique",
        label: "Reach",
        availability: "General Availability",
      },
      {
        key: "video_views",
        label: "Post Video Views",
        availability: "General Availability",
      },
      {
        key: "reactions",
        label: "Reactions",
        availability: "General Availability",
      },
      {
        key: "likes",
        label: "Total Likes",
        availability: "General Availability",
      },
      {
        key: "comments_count",
        label: "Total Comments",
        availability: "General Availability",
      },
      {
        key: "saves",
        label: "Total Saves",
        availability: "General Availability",
      },
      {
        key: "shares_count",
        label: "Total Shares",
        availability: "General Availability",
      },
      {
        key: "story_replies",
        label: "Story Replies",
        availability: "General Availability",
      },
      {
        key: "posts_sent_count",
        label: "Posts Sent Count",
        availability: "General Availability",
      },
      {
        key: "posts_sent_by_post_type",
        label: "Posts Sent By Post Type",
        availability: "General Availability",
      },
      {
        key: "posts_sent_by_content_type",
        label: "Posts Sent By Content Type",
        availability: "General Availability",
      },
      {
        key: "views",
        label: "Total Views",
        availability: "General Availability",
      },
    ],
    postMetrics: [
      {
        key: "lifetime.comments_count",
        label: "Comments",
        availability: "General Availability",
      },
      {
        key: "lifetime.impressions",
        label: "Impressions",
        availability: "General Availability",
      },
      {
        key: "lifetime.likes",
        label: "Likes",
        availability: "General Availability",
      },
      {
        key: "lifetime.impressions_unique",
        label: "Reach",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions",
        label: "Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.reels_unique_session_plays",
        label: "Reels Unique Session Plays",
        availability: "General Availability",
      },
      {
        key: "lifetime.saves",
        label: "Saves",
        availability: "General Availability",
      },
      {
        key: "lifetime.shares_count",
        label: "Shares",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_shares_count",
        label: "Post Shares",
        availability: "General Availability",
      },
      {
        key: "lifetime.link_in_bio_clicks",
        label: "Link in Bio Clicks",
        availability: "General Availability",
      },
      {
        key: "lifetime.story_exits",
        label: "Story Exits",
        availability: "General Availability",
      },
      {
        key: "lifetime.comments_count",
        label: "Story Replies",
        availability: "General Availability",
      },
      {
        key: "lifetime.story_taps_back",
        label: "Story Taps Back",
        availability: "General Availability",
      },
      {
        key: "lifetime.story_taps_forward",
        label: "Story Taps Forward",
        availability: "General Availability",
      },
      {
        key: "lifetime.video_view_time",
        label: "Video View Time",
        availability: "General Availability",
      },
      {
        key: "lifetime.video_view_time_per_view",
        label: "Average Video Time Watched",
        availability: "General Availability",
      },
      {
        key: "lifetime.video_views",
        label: "Video Views",
        availability: "General Availability",
      },
      {
        key: "lifetime.views",
        label: "Views",
        availability: "General Availability",
      },
      {
        key: "lifetime.sentiment_comments_positive_count",
        label: "Positive Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_negative_count",
        label: "Negative Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_neutral_count",
        label: "Neutral Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_unclassified_count",
        label: "Unclassified Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.net_sentiment_score",
        label: "Net Sentiment Score",
        availability: "Premium Analytics Required",
      },
    ],
    calculatedProfileMetrics: [
      {
        name: "Followers",
        formula:
          "Followers = the last available lifetime_snapshot.followers_countmetric",
        isDefault: false,
      },
      {
        name: "Engagements",
        formula:
          "Engagements = Likes + Comments + Shares + Saves + Story Replies",
        isDefault: true,
      },
      {
        name: "Engagement Rate (per Follower)",
        formula: "Engagement Rate (per Follower) = Engagements / Followers",
        isDefault: false,
      },
      {
        name: "Engagement Rate (per Impression)",
        formula: "Engagement Rate (per Impression) = Engagements / Impressions",
        isDefault: false,
      },
    ],
    calculatedPostMetrics: [
      {
        name: "Engagements",
        formula:
          "Engagements = Likes + Comments + Shares + Saves + Story Replies",
        isDefault: true,
      },
      {
        name: "Engagement Rate (per Follower)",
        formula: "Engagement Rate (per Follower) = Engagements / Followers",
        isDefault: false,
      },
      {
        name: "Engagement Rate (per Impression)",
        formula: "Engagement Rate (per Impression) = Engagements / Impressions",
        isDefault: false,
      },
      {
        name: "Engagement Rate (per Reach)",
        formula: "Engagement Rate (per Reach) = Engagements / Reach",
        isDefault: false,
      },
      {
        name: "Click-Through Rate",
        formula: "Click-Through Rate = Post Link Clicks / Impressions",
        isDefault: false,
      },
    ],
  },

  // Doc sections:
  //   "LinkedIn: Owned Profile Metrics"
  //   "LinkedIn: Calculated Profile Metrics"
  //   "LinkedIn: Post Metrics"
  //   "LinkedIn: Calculated Post Metrics"
  LINKEDIN: {
    network: "LINKEDIN",
    profileMetrics: [
      {
        key: "lifetime_snapshot.followers_count",
        label: "Followers",
        availability: "General Availability",
      },
      {
        key: "followers_by_job_function",
        label: "Followers By Job",
        availability: "General Availability",
      },
      {
        key: "followers_by_seniority",
        label: "Followers By Seniority",
        availability: "General Availability",
      },
      {
        key: "net_follower_growth",
        label: "Net Follower Growth",
        availability: "General Availability",
      },
      {
        key: "followers_gained",
        label: "Followers Gained",
        availability: "General Availability",
      },
      {
        key: "followers_gained_organic",
        label: "Organic Followers Gained",
        availability: "General Availability",
      },
      {
        key: "followers_gained_paid",
        label: "Paid Followers Gained",
        availability: "General Availability",
      },
      {
        key: "followers_lost",
        label: "Followers Lost",
        availability: "General Availability",
      },
      {
        key: "impressions",
        label: "Impressions",
        availability: "General Availability",
      },
      {
        key: "impressions_unique",
        label: "Reach",
        availability: "General Availability",
      },
      {
        key: "reactions",
        label: "Reactions",
        availability: "General Availability",
      },
      {
        key: "comments_count",
        label: "Comments",
        availability: "General Availability",
      },
      {
        key: "shares_count",
        label: "Shares",
        availability: "General Availability",
      },
      {
        key: "post_content_clicks",
        label: "Post Clicks (All)",
        availability: "General Availability",
      },
      {
        key: "posts_sent_count",
        label: "Posts Sent Count",
        availability: "General Availability",
      },
      {
        key: "posts_sent_by_post_type",
        label: "Posts Sent By Post Type",
        availability: "General Availability",
      },
      {
        key: "posts_sent_by_content_type",
        label: "Posts Sent By Content Type",
        availability: "General Availability",
      },
    ],
    postMetrics: [
      {
        key: "lifetime.impressions",
        label: "Impressions",
        availability: "General Availability",
      },
      {
        key: "lifetime.impressions_unique",
        label: "Unique Impressions",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions",
        label: "Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.comments_count",
        label: "Comments",
        availability: "General Availability",
      },
      {
        key: "lifetime.shares_count",
        label: "Shares",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_shares_count",
        label: "Post Shares",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_content_clicks",
        label: "Post Clicks (All)",
        availability: "General Availability",
      },
      {
        key: "lifetime.video_views",
        label: "Video Views",
        availability: "General Availability",
      },
      {
        key: "lifetime.video_views_unique",
        label: "Unique Video Views",
        availability: "General Availability",
      },
      {
        key: "lifetime.video_view_time",
        label: "Video View Time",
        availability: "General Availability",
      },
      {
        key: "lifetime.vote_count",
        label: "Poll Votes",
        availability: "General Availability",
      },
      {
        key: "lifetime.sentiment_comments_positive_count",
        label: "Positive Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_negative_count",
        label: "Negative Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_neutral_count",
        label: "Neutral Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_unclassified_count",
        label: "Unclassified Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.net_sentiment_score",
        label: "Net Sentiment Score",
        availability: "Premium Analytics Required",
      },
    ],
    calculatedProfileMetrics: [
      {
        name: "Followers",
        formula:
          "Followers = the last available lifetime_snapshot.followers_countmetric",
        isDefault: false,
      },
      {
        name: "Engagements",
        formula:
          "Engagements = Reactions + Comments + Shares + Post Clicks (All)",
        isDefault: true,
      },
      {
        name: "Engagement Rate (per Follower)",
        formula: "Engagement Rate (per Follower) = Engagements / Followers",
        isDefault: false,
      },
      {
        name: "Engagement Rate (per Impression)",
        formula: "Engagement Rate (per Impression) = Engagements / Impressions",
        isDefault: false,
      },
    ],
    calculatedPostMetrics: [
      {
        name: "Engagements",
        formula:
          "Engagements = Reactions + Comments + Shares + Post Clicks (All)",
        isDefault: true,
      },
      {
        name: "Engagement Rate (per Follower)",
        formula: "Engagement Rate (per Follower) = Engagements / Followers",
        isDefault: false,
      },
      {
        name: "Engagement Rate (per Impression)",
        formula: "Engagement Rate (per Impression) = Engagements / Impressions",
        isDefault: false,
      },
      {
        name: "Engagement Rate (per Reach)",
        formula: "Engagement Rate (per Reach) = Engagements / Reach",
        isDefault: false,
      },
    ],
  },

  // Doc sections:
  //   "YouTube: Owned Profile Metrics"
  //   "YouTube: Calculated Profile Metrics"
  //   "YouTube: Post Metrics"
  //   "YouTube: Calculated Post Metrics"
  YOUTUBE: {
    network: "YOUTUBE",
    profileMetrics: [
      {
        key: "lifetime_snapshot.followers_count",
        label: "Followers",
        availability: "General Availability",
      },
      {
        key: "net_follower_growth",
        label: "Net Follower Growth",
        availability: "General Availability",
      },
      {
        key: "followers_gained",
        label: "Followers Gained",
        availability: "General Availability",
      },
      {
        key: "followers_lost",
        label: "Followers Lost",
        availability: "General Availability",
      },
      {
        key: "posts_sent_count",
        label: "Posts Sent Count",
        availability: "General Availability",
      },
    ],
    postMetrics: [
      {
        key: "lifetime.annotation_clicks",
        label: "Annotation Clicks",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.annotation_click_through_rate",
        label: "Annotation Click Rate",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.annotation_clickable_impressions",
        label: "Clickable Annotation Impressions",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.annotation_closable_impressions",
        label: "Closable Annotation Impressions",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.annotation_closes",
        label: "Annotation Closes",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.annotation_close_rate",
        label: "Annotation Close Rate",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.annotation_impressions",
        label: "Annotation Impressions",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.card_clicks",
        label: "Card Clicks",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.card_impressions",
        label: "Card Impressions",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.card_click_rate",
        label: "Card Click Rate",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.card_teaser_clicks",
        label: "Card Teaser Clicks",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.card_teaser_impressions",
        label: "Card Teaser Impressions",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.card_teaser_click_rate",
        label: "Card Teaser Click Rate",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.estimated_minutes_watched",
        label: "Estimated Minutes Watched",
        availability: "General Availability",
      },
      {
        key: "lifetime.estimated_red_minutes_watched",
        label: "Estimated YT Red Minutes Watched",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.post_content_clicks_other",
        label: "Content Click Other",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.shares_count",
        label: "Shares",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_shares_count",
        label: "Post Shares",
        availability: "General Availability",
      },
      {
        key: "lifetime.subscribers_gained",
        label: "Subscribers Gained",
        availability: "General Availability",
      },
      {
        key: "lifetime.subscribers_lost",
        label: "Subscribers Lost",
        availability: "General Availability",
      },
      {
        key: "lifetime.red_video_views",
        label: "YT Red Video Views",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views",
        label: "Video Views",
        availability: "General Availability",
      },
      {
        key: "lifetime.likes",
        label: "Video Likes",
        availability: "General Availability",
      },
      {
        key: "lifetime.dislikes",
        label: "Video Dislikes",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions",
        label: "Video Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.comments_count",
        label: "Video Comments",
        availability: "General Availability",
      },
      {
        key: "lifetime.videos_added_to_playlist",
        label: "Video Added to Playlist",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.videos_removed_from_playlist",
        label: "Video From to Playlist",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_positive_count",
        label: "Positive Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_negative_count",
        label: "Negative Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_neutral_count",
        label: "Neutral Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_unclassified_count",
        label: "Unclassified Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.net_sentiment_score",
        label: "Net Sentiment Score",
        availability: "Premium Analytics Required",
      },
    ],
    calculatedProfileMetrics: [
      {
        name: "Net Follower Growth",
        formula: "Net Follower Growth = Followers Gained - Followers Lost",
        isDefault: false,
      },
      {
        name: "Video Engagements",
        formula:
          "Video Engagements = Comments + Likes + Dislikes + Shares + Subscribers Gained + Annotation Clicks + Card Clicks",
        isDefault: true,
      },
      {
        name: "Video Engagements Per View",
        formula: "Video Engagements Per View = Video Engagements / Video Views",
        isDefault: true,
      },
    ],
    calculatedPostMetrics: [
      {
        name: "Content Click Other",
        formula: "Content Click Other = Annotation Clicks + Card Clicks",
        isDefault: false,
      },
      {
        name: "Video Reactions",
        formula: "Video Reactions = Likes + Dislikes",
        isDefault: false,
      },
      {
        name: "Video Engagements",
        formula:
          "Video Engagements = Comments + Likes + Dislikes + Shares + Subscribers Gained + Annotation Clicks + Card Clicks",
        isDefault: true,
      },
      {
        name: "Video Engagements Per View",
        formula: "Video Engagements Per View = Video Engagements/Video Views",
        isDefault: true,
      },
    ],
  },

  // Doc sections:
  //   "Pinterest: Owned Profile Metrics"
  //   "Pinterest: Calculated Post Metrics"
  //   "Pinterest: Post Metrics"
  PINTEREST: {
    network: "PINTEREST",
    profileMetrics: [
      {
        key: "lifetime_snapshot.followers_count",
        label: "Followers Count",
        availability: "General Availability",
      },
      {
        key: "lifetime_snapshot.following_count",
        label: "Following Count",
        availability: "General Availability",
      },
      {
        key: "followers_gained",
        label: "Followers Gained",
        availability: "General Availability",
      },
      {
        key: "followers_lost",
        label: "Followers Lost",
        availability: "General Availability",
      },
      {
        key: "net_follower_growth",
        label: "Net Follower Growth",
        availability: "General Availability",
      },
      {
        key: "net_following_growth",
        label: "Net Following Growth",
        availability: "General Availability",
      },
      {
        key: "pin_count",
        label: "Pin Count",
        availability: "General Availability",
      },
      {
        key: "inbox_counts_sent",
        label: "Pin Sent",
        availability: "General Availability",
      },
      {
        key: "inbox_counts_received",
        label: "Pin Received",
        availability: "General Availability",
      },
    ],
    postMetrics: [
      {
        key: "lifetime.comments_count",
        label: "Comments",
        availability: "General Availability",
      },
      {
        key: "lifetime.saves",
        label: "Pin Saves",
        availability: "General Availability",
      },
    ],
    calculatedProfileMetrics: [],
    calculatedPostMetrics: [
      {
        name: "Net Follower Growth",
        formula: "Net Follower Growth = Followers Gained - Followers Lost",
        isDefault: false,
      },
    ],
  },

  // Doc sections:
  //   "Threads: Owned Profile Metrics"
  //   "Threads: Calculated Profile Metrics"
  //   "Threads: Post Metrics"
  //   "Threads: Calculated Post Metrics"
  THREADS: {
    network: "THREADS",
    profileMetrics: [
      {
        key: "lifetime_snapshot.followers_by_age_gender",
        label: "Followers By Age Gender",
        availability: "General Availability",
      },
      {
        key: "lifetime_snapshot.followers_by_city",
        label: "Followers By City",
        availability: "General Availability",
      },
      {
        key: "lifetime_snapshot.followers_by_country",
        label: "Followers By Country",
        availability: "General Availability",
      },
      { key: "likes", label: "Likes", availability: "General Availability" },
      {
        key: "profile_views",
        label: "Profile Views",
        availability: "General Availability",
      },
      {
        key: "quotes_count",
        label: "Quotes",
        availability: "General Availability",
      },
      {
        key: "comments_count",
        label: "Replies",
        availability: "General Availability",
      },
      {
        key: "reposts_count",
        label: "Reposts",
        availability: "General Availability",
      },
      {
        key: "shares_count",
        label: "Shares",
        availability: "General Availability",
      },
    ],
    postMetrics: [
      {
        key: "lifetime.comments_count",
        label: "Replies",
        availability: "General Availability",
      },
      {
        key: "lifetime.impressions",
        label: "Impressions",
        availability: "General Availability",
      },
      {
        key: "lifetime.likes",
        label: "Likes",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions",
        label: "Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.shares_count",
        label: "Shares",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_shares_count",
        label: "Post Shares",
        availability: "General Availability",
      },
      {
        key: "lifetime.sentiment_comments_positive_count",
        label: "Positive Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_negative_count",
        label: "Negative Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_neutral_count",
        label: "Neutral Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_unclassified_count",
        label: "Unclassified Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.net_sentiment_score",
        label: "Net Sentiment Score",
        availability: "Premium Analytics Required",
      },
    ],
    calculatedProfileMetrics: [
      {
        name: "Shares",
        formula: "Shares = Reposts + Quotes",
        isDefault: false,
      },
      {
        name: "Engagements",
        formula: "Engagements = Likes + Replies + Shares",
        isDefault: true,
      },
    ],
    calculatedPostMetrics: [
      {
        name: "Engagements",
        formula: "Engagements = Reactions + Comments + Shares",
        isDefault: true,
      },
      {
        name: "Engagement Rate (per Impression)",
        formula: "Engagement Rate (per Impression) = Engagements / Impressions",
        isDefault: false,
      },
    ],
  },

  // Doc sections:
  //   "TikTok: Owned Profile Metrics"
  //   "TikTok: Calculated Profile Metrics"
  //   "TikTok: Post Metrics"
  //   "TikTok: Calculated Post Metrics"
  TIKTOK: {
    network: "TIKTOK",
    profileMetrics: [
      {
        key: "comments_count_total",
        label: "Comments",
        availability: "General Availability",
      },
      {
        key: "lifetime_snapshot.followers_by_country",
        label: "Followers By Country",
        availability: "General Availability",
      },
      {
        key: "lifetime_snapshot.followers_by_gender",
        label: "Followers By Gender",
        availability: "General Availability",
      },
      {
        key: "lifetime_snapshot.followers_count",
        label: "Followers Count",
        availability: "General Availability",
      },
      {
        key: "likes_total",
        label: "Likes",
        availability: "General Availability",
      },
      {
        key: "net_follower_growth",
        label: "Net Follower Growth",
        availability: "General Availability",
      },
      {
        key: "posts_sent_by_post_type",
        label: "Published Posts by Post Type",
        availability: "General Availability",
      },
      {
        key: "posts_sent_count",
        label: "Published Post",
        availability: "General Availability",
      },
      {
        key: "profile_views_total",
        label: "Profiles Views",
        availability: "General Availability",
      },
      {
        key: "shares_count_total",
        label: "Shares",
        availability: "General Availability",
      },
      {
        key: "video_views_total",
        label: "Video Views",
        availability: "General Availability",
      },
    ],
    postMetrics: [
      {
        key: "lifetime.video_view_time_per_view",
        label: "Average Video Time Watched",
        availability: "General Availability",
      },
      {
        key: "lifetime.comments_count",
        label: "Comments",
        availability: "General Availability",
      },
      {
        key: "lifetime.video_views_p100_per_view",
        label: "Full Video Watch Rate",
        availability: "General Availability",
      },
      {
        key: "lifetime.impression_source_follow",
        label: "Impression Source Follow",
        availability: "General Availability",
      },
      {
        key: "lifetime.impression_source_for_you",
        label: "Impression Source For You",
        availability: "General Availability",
      },
      {
        key: "lifetime.impression_source_hashtag",
        label: "Impression Source Hashtag",
        availability: "General Availability",
      },
      {
        key: "lifetime.impression_source_personal_profile",
        label: "Impression Source Personal Profile",
        availability: "General Availability",
      },
      {
        key: "lifetime.impression_source_sound",
        label: "Impression Source Sound",
        availability: "General Availability",
      },
      {
        key: "lifetime.impression_source_unspecified",
        label: "Impression Source Unspecified",
        availability: "General Availability",
      },
      {
        key: "lifetime.likes",
        label: "Likes",
        availability: "General Availability",
      },
      {
        key: "lifetime.impressions_unique",
        label: "Reach",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions",
        label: "Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.shares_count",
        label: "Shares",
        availability: "General Availability",
      },
      {
        key: "lifetime.post_shares_count",
        label: "Post Shares",
        availability: "General Availability",
      },
      {
        key: "video_length",
        label: "Video Length",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_view_time",
        label: "Video View Time",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.video_views",
        label: "Video Views",
        availability: "General Availability",
      },
      {
        key: "lifetime.sentiment_comments_positive_count",
        label: "Positive Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_negative_count",
        label: "Negative Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_neutral_count",
        label: "Neutral Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.sentiment_comments_unclassified_count",
        label: "Unclassified Comments",
        availability: "Premium Analytics Required",
      },
      {
        key: "lifetime.net_sentiment_score",
        label: "Net Sentiment Score",
        availability: "Premium Analytics Required",
      },
    ],
    calculatedProfileMetrics: [
      {
        name: "Engagements",
        formula: "Engagements = Likes + Comments + Shares",
        isDefault: true,
      },
      {
        name: "Engagement Rate (per Impression)",
        formula: "Engagement Rate (per Impression) = Engagements / Impressions",
        isDefault: false,
      },
    ],
    calculatedPostMetrics: [
      {
        name: "Engagements",
        formula: "Engagements = Likes + Comments + Shares",
        isDefault: true,
      },
      {
        name: "Engagement Rate (per Impression)",
        formula: "Engagement Rate (per Impression) = Engagements / Impressions",
        isDefault: false,
      },
    ],
  },

  // Doc sections:
  //   "Bluesky: Post Metrics"
  //   "Bluesky: Calculated Post Metrics"
  BLUESKY: {
    network: "BLUESKY",
    profileMetrics: [],
    postMetrics: [
      {
        key: "lifetime.comments_count",
        label: "Replies",
        availability: "General Availability",
      },
      {
        key: "lifetime.likes",
        label: "Likes",
        availability: "General Availability",
      },
      {
        key: "lifetime.quotes_count",
        label: "Quotes",
        availability: "General Availability",
      },
      {
        key: "lifetime.reactions",
        label: "Reactions",
        availability: "General Availability",
      },
      {
        key: "lifetime.reposts_count",
        label: "Reposts",
        availability: "General Availability",
      },
      {
        key: "lifetime.shares_count",
        label: "Shares",
        availability: "General Availability",
      },
    ],
    calculatedProfileMetrics: [],
    calculatedPostMetrics: [
      {
        name: "Shares",
        formula: "Shares = Reposts + Quotes",
        isDefault: false,
      },
      {
        name: "Engagements",
        formula: "Engagements = Replies + Reactions + Shares",
        isDefault: true,
      },
    ],
  },
} as const satisfies Partial<Record<Network, NetworkMetricCatalog>>;

export type MetricsNetwork = keyof typeof METRIC_CATALOG;

export function getMetricCatalog(
  network: Network,
): NetworkMetricCatalog | undefined {
  return (METRIC_CATALOG as Partial<Record<Network, NetworkMetricCatalog>>)[
    network
  ];
}
