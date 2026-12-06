/**
 * DemoListeningSource: realistic, made-up public messages for a topic, the
 * same every time for the same topic and day (seeded random). Nothing is
 * fetched from anywhere.
 *
 * - Public messages mention the topic's keywords (sometimes all of them,
 *   sometimes a word to exclude, so the query has work to do) and often a
 *   theme keyword; sentiment drives the wording and the raw score.
 * - Connected-profile messages: a few posts a day from each connected
 *   profile on the topic's networks ("Connected Profile Data").
 * - Fields follow the doc's "Listening Message Fields" table: a field is
 *   filled only on the networks the doc lists it for.
 * - distribution_type has no values in the doc; the demo uses its own
 *   labels ORIGINAL, REPLY, QUOTE and REPOST. Reposts are Bluesky only
 *   (the doc's "Scaling Metrics with Reposts").
 * - Topic Metrics have no per-network table in the doc. The demo fills
 *   likes, replies, shares_count and impressions everywhere, quote_count
 *   and repost_count on Bluesky and reshare_count on Tumblr; engagements is
 *   the sum of the counts it filled.
 */
import type {
  ContentCategory,
  ListeningNetwork,
  Sentiment,
} from "@/generated/prisma/enums";
import {
  fieldAvailableOn,
  type ListeningMessageField,
} from "@/lib/listening/fields";
import { containsTerm } from "@/lib/listening/topic";
import { FIRST_NAMES, LANGUAGES, LAST_NAMES } from "@/providers/demo/fixtures";
import { createRandom, hashSeed, type Random } from "@/providers/demo/random";

import type {
  ListeningCollectRequest,
  ListeningConnectedProfile,
  ListeningSource,
  ListeningSourceMessage,
  ListeningVisualMedia,
} from "./types";

const DAY_MS = 86_400_000;
const MEDIA_PATH = "/api/demo-media";

/** Demo values for the doc's distribution_type (the doc lists none). */
export const DEMO_DISTRIBUTION_TYPES = [
  "ORIGINAL",
  "REPLY",
  "QUOTE",
  "REPOST",
] as const;

const OPINIONS: Record<
  Exclude<Sentiment, "UNCLASSIFIED">,
  readonly string[]
> = {
  POSITIVE: [
    "Honestly {kw} has been a game changer for my mornings.",
    "Really impressed with {kw} lately, great work.",
    "Love how {kw} keeps getting better.",
    "Can't stop recommending {kw} to friends.",
    "{kw} just made my week. Thank you!",
  ],
  NEUTRAL: [
    "Has anyone compared {kw} with the alternatives?",
    "Reading about {kw} this week. Thoughts?",
    "New article on {kw} trends for next year.",
    "Trying {kw} for the first time tomorrow.",
    "Quick poll: how often do you use {kw}?",
  ],
  NEGATIVE: [
    "Not a fan of the recent changes to {kw}.",
    "{kw} prices keep going up, not great.",
    "Had a frustrating experience with {kw} today.",
    "Waited 40 minutes for {kw}. Never again.",
    "Why is {kw} so hard to find lately?",
  ],
};

const UNCLASSIFIED_TEXTS = ["{kw}", "{kw} 👀", "{kw}?!"];

const CONNECTED_TEXTS = [
  "Thanks for all the love this week! {kw}",
  "New in store: our seasonal menu. {kw}",
  "Behind the scenes with our team. {kw}",
  "Tell us your favourite way to enjoy {kw}.",
];

const EMOTICONS: Record<Exclude<Sentiment, "UNCLASSIFIED">, string[]> = {
  POSITIVE: ["😍", "🙌", "☕", "👍"],
  NEUTRAL: ["🤔", "👀"],
  NEGATIVE: ["😡", "👎", "😞"],
};

/** City, province, country (ISO code) — consistent tuples. */
const PLACES = [
  ["Seattle", "Washington", "US"],
  ["Chicago", "Illinois", "US"],
  ["Austin", "Texas", "US"],
  ["Toronto", "Ontario", "CA"],
  ["London", "England", "GB"],
  ["Manchester", "England", "GB"],
  ["Mumbai", "Maharashtra", "IN"],
  ["Bengaluru", "Karnataka", "IN"],
  ["Berlin", "Berlin", "DE"],
  ["São Paulo", "São Paulo", "BR"],
  ["Sydney", "New South Wales", "AU"],
  ["Lyon", "Auvergne-Rhône-Alpes", "FR"],
] as const;

const SITES = [
  ["Daily Brew News", "https://news.example.com"],
  ["The Morning Cup", "https://morningcup.example.org"],
  ["Local Eats Blog", "https://localeats.example.net"],
] as const;

const NETWORK_HOSTS: Record<ListeningNetwork, string> = {
  FACEBOOK: "facebook.example",
  INSTAGRAM: "instagram.example",
  LINKEDIN: "linkedin.example",
  YOUTUBE: "youtube.example",
  TIKTOK: "tiktok.example",
  BLUESKY: "bluesky.example",
  TUMBLR: "tumblr.example",
  WWW: "web.example",
};

/** Relative share of public volume per network. */
const NETWORK_WEIGHT: Record<ListeningNetwork, number> = {
  FACEBOOK: 5,
  INSTAGRAM: 6,
  LINKEDIN: 2,
  YOUTUBE: 2,
  TIKTOK: 4,
  BLUESKY: 4,
  TUMBLR: 1,
  WWW: 3,
};

interface Author {
  key: string;
  name: string;
  screenName: string;
  followers: number;
  place: (typeof PLACES)[number];
  language: string;
}

/** A stable pool of authors per topic, so authors post more than once. */
function authorPool(topicId: string): Author[] {
  const rng = createRandom(hashSeed("listening-authors", topicId));
  return Array.from({ length: 80 }, (_, i) => {
    const first = rng.pick(FIRST_NAMES);
    const last = rng.pick(LAST_NAMES);
    // Mostly small accounts, a few large ones.
    const followers = Math.round(
      10 ** rng.float(1.3, rng.chance(0.08) ? 6 : 4.3),
    );
    return {
      key: `${hashSeed(topicId, i).toString(36)}`,
      name: `${first} ${last}`,
      screenName: `${first}${last}${i}`.toLowerCase(),
      followers,
      place: rng.pick(PLACES),
      language: rng.pick(LANGUAGES),
    };
  });
}

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .map((w) => w.match(/[A-Za-z]/)?.[0] ?? "")
      .join("")
      .slice(0, 2)
      .toUpperCase() || "U"
  );
}

function avatar(seed: string, name: string) {
  return `${MEDIA_PATH}/avatar-${hashSeed("avatar", seed).toString(36)}-${initials(name)}.svg`;
}

function media(
  guid: string,
  category: ContentCategory,
): ListeningVisualMedia[] {
  const seed = hashSeed("listening-media", guid);
  const item = (type: "PHOTO" | "VIDEO", i: number): ListeningVisualMedia => ({
    mediaUrl: `${MEDIA_PATH}/${type.toLowerCase()}-${hashSeed(seed, i).toString(36)}.svg`,
    mediaType: type,
  });
  if (category === "PHOTO") return [item("PHOTO", 0)];
  if (category === "VIDEO") return [item("VIDEO", 0)];
  if (category === "ALBUM") return [0, 1, 2].map((i) => item("PHOTO", i));
  return [];
}

function categoryFor(network: ListeningNetwork, rng: Random): ContentCategory {
  if (network === "YOUTUBE" || network === "TIKTOK") return "VIDEO";
  if (network === "INSTAGRAM")
    return rng.weighted(["PHOTO", "VIDEO", "ALBUM"] as const, [5, 3, 2]);
  return rng.weighted(["TEXT", "PHOTO", "LINK", "VIDEO", "POLL"] as const, [
    6,
    3,
    2,
    1,
    network === "LINKEDIN" ? 1 : 0,
  ]);
}

function sentimentScore(sentiment: Sentiment, rng: Random) {
  const raw =
    sentiment === "POSITIVE"
      ? rng.float(0.2, 1)
      : sentiment === "NEGATIVE"
        ? rng.float(-1, -0.2)
        : rng.float(-0.19, 0.19);
  return Math.round(raw * 1000) / 1000;
}

/** Keeps only the fields the doc lists for the network. */
function onlyDocumentedFields(
  m: ListeningSourceMessage,
): ListeningSourceMessage {
  const has = (field: ListeningMessageField) =>
    fieldAvailableOn(field, m.network);
  return {
    ...m,
    contentCategory: has("content_category") ? m.contentCategory : null,
    title: has("title") ? m.title : null,
    permaLink: has("perma_link") ? m.permaLink : null,
    profileGuid: has("profile_guid") ? m.profileGuid : null,
    fromGuid: has("from.guid") ? m.fromGuid : null,
    fromName: has("from.name") ? m.fromName : null,
    fromScreenName: has("from.screen_name") ? m.fromScreenName : null,
    fromProfilePicture: has("from.profile_picture")
      ? m.fromProfilePicture
      : null,
    fromProfileUrl: has("from.profile_url") ? m.fromProfileUrl : null,
    fromFollowersCount: has("from.followers_count")
      ? m.fromFollowersCount
      : null,
    text: has("text") ? m.text : null,
    hashtags: has("hashtags") ? m.hashtags : [],
    visualMedia: has("visual_media") ? m.visualMedia : [],
    locationCity: has("location.city") ? m.locationCity : null,
    locationProvince: has("location.province") ? m.locationProvince : null,
    locationCountry: has("location.country") ? m.locationCountry : null,
    sourceName: has("source.name") ? m.sourceName : null,
    sourceUrl: has("source.url") ? m.sourceUrl : null,
    parentMessageId: has("parent_message_id") ? m.parentMessageId : null,
    explicitLabel: has("explicit_label") ? m.explicitLabel : null,
    explicitProbability: has("explicit_probability")
      ? m.explicitProbability
      : null,
    mentions: has("mentions") ? m.mentions : [],
    emoticons: has("emoticons") ? m.emoticons : [],
    keywords: has("keywords") ? m.keywords : [],
    relatedWords: has("related_words") ? m.relatedWords : [],
  };
}

function engagementCounts(
  network: ListeningNetwork,
  followers: number,
  rng: Random,
) {
  const reach = Math.max(1, Math.sqrt(followers));
  const likes = Math.round(rng.float(0, 3) * reach);
  const replies = Math.round(likes * rng.float(0, 0.15));
  const sharesCount = Math.round(likes * rng.float(0, 0.12));
  const quoteCount =
    network === "BLUESKY" ? Math.round(likes * rng.float(0, 0.05)) : null;
  const repostCount =
    network === "BLUESKY" ? Math.round(likes * rng.float(0, 0.2)) : null;
  const reshareCount =
    network === "TUMBLR" ? Math.round(likes * rng.float(0, 0.3)) : null;
  const engagements =
    likes +
    replies +
    sharesCount +
    (quoteCount ?? 0) +
    (repostCount ?? 0) +
    (reshareCount ?? 0);
  return {
    likes,
    replies,
    sharesCount,
    quoteCount,
    repostCount,
    reshareCount,
    engagements,
    impressions: Math.round(followers * rng.float(0.05, 0.6)) + engagements,
  };
}

function fill(template: string, keyword: string) {
  return template.replace("{kw}", keyword);
}

function tagOf(term: string) {
  return term.replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
}

function foundTerms(text: string, terms: readonly string[]) {
  return terms.filter((t) => containsTerm(text, t));
}

function publicMessages(
  request: ListeningCollectRequest,
  authors: Author[],
  day: number,
): ListeningSourceMessage[] {
  const date = new Date(day).toISOString().slice(0, 10);
  const rng = createRandom(hashSeed("listening-public", request.topicId, date));
  const networks = request.networks;
  const weights = networks.map((n) => NETWORK_WEIGHT[n]);
  // A gentle weekly rhythm with the odd spike.
  const weekday = new Date(day).getUTCDay();
  const base = weekday === 0 || weekday === 6 ? 4 : 7;
  const count = rng.int(base - 2, base + 4) + (rng.chance(0.06) ? 12 : 0);
  const out: ListeningSourceMessage[] = [];
  for (let i = 0; i < count; i += 1) {
    const createdTime = new Date(day + rng.int(0, 1439) * 60_000);
    const network = rng.weighted(networks, weights);
    const author = rng.pick(authors);
    const sentiment = rng.weighted(
      ["POSITIVE", "NEUTRAL", "NEGATIVE", "UNCLASSIFIED"] as const,
      [5, 4, 2, 1],
    );
    const keywords =
      request.keywordMode === "ALL" && rng.chance(0.7)
        ? [...request.keywords]
        : [rng.pick(request.keywords)];
    const template =
      sentiment === "UNCLASSIFIED"
        ? rng.pick(UNCLASSIFIED_TEXTS)
        : rng.pick(OPINIONS[sentiment]);
    let text = fill(template, keywords.join(" and "));
    if (request.relatedTerms.length > 0 && rng.chance(0.6)) {
      text += ` The ${rng.pick(request.relatedTerms).toLowerCase()} stood out.`;
    }
    if (request.excludeTerms.length > 0 && rng.chance(0.1)) {
      text += ` (${rng.pick(request.excludeTerms)})`;
    }
    const emoticons =
      sentiment !== "UNCLASSIFIED" && rng.chance(0.4)
        ? [rng.pick(EMOTICONS[sentiment])]
        : [];
    if (emoticons.length > 0) text += ` ${emoticons[0]}`;

    const guid = `demo_listen_${network.toLowerCase()}_${hashSeed(request.topicId, date, i).toString(36)}`;
    const distribution = rng.weighted(
      DEMO_DISTRIBUTION_TYPES,
      network === "BLUESKY" ? [60, 15, 10, 15] : [75, 25, 0, 0],
    );
    const isRepost = distribution === "REPOST";
    const category = categoryFor(network, rng);
    const site = rng.pick(SITES);
    const explicitProbability =
      Math.round(rng.float(0, 0.3) ** 2 * 1000) / 1000;
    const counts = engagementCounts(network, author.followers, rng);
    const authorGuid = `demo_listen_author_${network.toLowerCase()}_${author.key}`;
    const mentions = rng.chance(0.15)
      ? [`@${rng.pick(authors).screenName}`]
      : [];
    out.push(
      onlyDocumentedFields({
        guid,
        network,
        customerProfileId: null,
        contentCategory: category,
        createdTime,
        text: mentions.length > 0 ? `${mentions[0]} ${text}` : text,
        title:
          network === "YOUTUBE" || (network === "LINKEDIN" && rng.chance(0.3))
            ? `${keywords[0]}: ${sentiment === "NEGATIVE" ? "an honest review" : "what you need to know"}`
            : null,
        permaLink: `https://${NETWORK_HOSTS[network]}/${author.screenName}/${guid}`,
        profileGuid: authorGuid,
        fromGuid: authorGuid,
        fromName: author.name,
        fromScreenName: author.screenName,
        fromProfilePicture: avatar(authorGuid, author.name),
        fromProfileUrl: `https://${NETWORK_HOSTS[network]}/${author.screenName}`,
        fromFollowersCount: author.followers,
        hashtags: rng.chance(0.5) ? keywords.map(tagOf) : [],
        visualMedia: media(guid, category),
        sentiment,
        sentimentRaw:
          sentiment === "UNCLASSIFIED" ? null : sentimentScore(sentiment, rng),
        language: author.language,
        locationCity: author.place[0],
        locationProvince: author.place[1],
        locationCountry: author.place[2],
        sourceName:
          network === "WWW" || network === "TUMBLR"
            ? network === "WWW"
              ? site[0]
              : `${author.name} on Tumblr`
            : null,
        sourceUrl:
          network === "WWW"
            ? site[1]
            : network === "TUMBLR"
              ? `https://${NETWORK_HOSTS.TUMBLR}/${author.screenName}`
              : null,
        parentMessageId:
          distribution === "REPLY"
            ? `demo_listen_parent_${hashSeed(guid, "parent").toString(36)}`
            : null,
        explicitLabel: explicitProbability > 0.06,
        explicitProbability,
        mentions,
        emoticons,
        keywords: foundTerms(text, request.keywords),
        relatedWords: foundTerms(text, request.relatedTerms),
        distributionType: distribution,
        isRepost,
        ...counts,
      }),
    );
    if (createdTime < request.since || createdTime >= request.until) out.pop();
  }
  return out;
}

function connectedMessages(
  request: ListeningCollectRequest,
  profile: ListeningConnectedProfile,
  day: number,
): ListeningSourceMessage[] {
  const date = new Date(day).toISOString().slice(0, 10);
  const rng = createRandom(
    hashSeed("listening-connected", request.topicId, profile.id, date),
  );
  const out: ListeningSourceMessage[] = [];
  const count = rng.weighted([0, 1, 2], [4, 4, 2]);
  const ownGuid = `demo_${profile.network.toLowerCase()}_${profile.nativeId}`;
  const followers = 5_000 + (hashSeed(profile.id) % 45_000);
  for (let i = 0; i < count; i += 1) {
    const createdTime = new Date(day + rng.int(8 * 60, 20 * 60) * 60_000);
    if (createdTime < request.since || createdTime >= request.until) continue;
    const keyword = rng.pick(request.keywords);
    const text = fill(rng.pick(CONNECTED_TEXTS), keyword);
    const guid = `demo_listen_own_${hashSeed(profile.id, date, i).toString(36)}`;
    const category = categoryFor(profile.network, rng);
    const counts = engagementCounts(profile.network, followers, rng);
    out.push(
      onlyDocumentedFields({
        guid,
        network: profile.network,
        customerProfileId: profile.id,
        contentCategory: category,
        createdTime,
        text,
        title:
          profile.network === "YOUTUBE" ? `${profile.name}: ${keyword}` : null,
        permaLink: `https://${NETWORK_HOSTS[profile.network]}/${profile.nativeId}/${guid}`,
        profileGuid: ownGuid,
        fromGuid: ownGuid,
        fromName: profile.name,
        fromScreenName: profile.nativeId,
        fromProfilePicture: avatar(ownGuid, profile.name),
        fromProfileUrl: `https://${NETWORK_HOSTS[profile.network]}/${profile.nativeId}`,
        fromFollowersCount: followers,
        hashtags: [tagOf(keyword)],
        visualMedia: media(guid, category),
        sentiment: "POSITIVE",
        sentimentRaw: sentimentScore("POSITIVE", rng),
        language: "en",
        locationCity: null,
        locationProvince: null,
        locationCountry: null,
        sourceName: null,
        sourceUrl: null,
        parentMessageId: null,
        explicitLabel: false,
        explicitProbability: 0.001,
        mentions: [],
        emoticons: [],
        keywords: foundTerms(text, request.keywords),
        relatedWords: foundTerms(text, request.relatedTerms),
        distributionType: "ORIGINAL",
        isRepost: false,
        ...counts,
      }),
    );
  }
  return out;
}

/** Messages for [since, until), day by day (UTC days). */
export function demoListeningMessages(
  request: ListeningCollectRequest,
): ListeningSourceMessage[] {
  if (request.keywords.length === 0 || request.networks.length === 0) return [];
  const authors = authorPool(request.topicId);
  const out: ListeningSourceMessage[] = [];
  const first = Date.parse(
    `${request.since.toISOString().slice(0, 10)}T00:00:00Z`,
  );
  for (let day = first; day < request.until.getTime(); day += DAY_MS) {
    out.push(...publicMessages(request, authors, day));
    for (const profile of request.connectedProfiles) {
      if (request.networks.includes(profile.network)) {
        out.push(...connectedMessages(request, profile, day));
      }
    }
  }
  return out;
}

export const demoListeningSource: ListeningSource = {
  key: "demo",
  label: "Demo data",
  backfillDays: 30,
  async collect(request) {
    return demoListeningMessages(request);
  },
};
