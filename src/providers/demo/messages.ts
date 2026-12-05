/**
 * Demo inbox and sent messages. For each profile and day the same seed gives
 * the same messages (same guids), so syncing again finds nothing new.
 *
 * Post types come only from the doc's Post Types table for the network, and
 * optional fields are filled only where the doc's Message Fields table lists
 * the network (src/providers/networks.ts).
 */
import type {
  ContentCategory,
  Network,
  PostType,
} from "@/generated/prisma/enums";

import {
  hasMessageField,
  type MessageKind,
  POST_TYPES,
  postTypesFor,
  replyPostTypeFor,
} from "../networks";
import type {
  ProfileContext,
  ProviderMessage,
  ProviderVisualMedia,
} from "../types";
import {
  ALERT_TEXTS,
  COMMENT_TEXTS,
  DM_TEXTS,
  FIRST_NAMES,
  HASHTAGS,
  LANGUAGES,
  LAST_NAMES,
  MENTION_TEXTS,
  PINTEREST_BOARDS,
  POST_TEXTS,
  POST_TITLES,
  REPLY_TEXTS,
  REVIEW_TEXTS,
} from "./fixtures";
import { createRandom, hashSeed, type Random } from "./random";

const DAY_MS = 24 * 60 * 60 * 1000;

export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function profileGuid(
  profile: Pick<ProfileContext, "network" | "nativeId">,
) {
  return `demo_${profile.network.toLowerCase()}_${profile.nativeId}`;
}

function contentCategoryFor(
  type: PostType,
  rng: Random,
): ContentCategory | null {
  const network = POST_TYPES[type].network;
  if (!hasMessageField(network, "content_category")) return null;
  const kind = POST_TYPES[type].kind;
  if (
    kind === "DM" ||
    kind === "COMMENT" ||
    kind === "REVIEW" ||
    kind === "REPLY" ||
    kind === "ALERT"
  ) {
    return "TEXT";
  }
  if (/VIDEO|TIKTOK_AD/.test(type)) return "VIDEO";
  if (type === "PINTEREST_PIN" || type === "PINTEREST_REPIN") return "PHOTO";
  if (type.startsWith("INSTAGRAM") || type === "FB_INSTAGRAM_AD_POST") {
    return rng.weighted(["PHOTO", "VIDEO", "ALBUM"] as const, [5, 3, 2]);
  }
  return rng.weighted(["TEXT", "PHOTO", "LINK", "VIDEO", "POLL"] as const, [
    4,
    3,
    2,
    1,
    network === "LINKEDIN" || network === "TWITTER" ? 0.5 : 0,
  ]);
}

function person(rng: Random) {
  const first = rng.pick(FIRST_NAMES);
  const last = rng.pick(LAST_NAMES);
  return {
    name: `${first} ${last}`,
    screenName: `${first}${last}`.toLowerCase() + rng.int(1, 99),
    guid: `demo_user_${hashSeed(first, last, rng.int(1, 1e6))}`,
  };
}

/**
 * Demo pictures and media are served by the app itself
 * (/api/demo-media/<name>.svg); nothing is fetched from a network. Derived
 * from the guid, not the day's random stream, so existing demo messages
 * keep their texts.
 */
export const DEMO_MEDIA_PATH = "/api/demo-media";

function initials(name: string | null) {
  const letters = (name ?? "")
    .split(/\s+/)
    .map((w) => w.match(/[A-Za-z]/)?.[0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return letters || "U";
}

function demoPicture(seed: string, name: string | null) {
  return `${DEMO_MEDIA_PATH}/avatar-${hashSeed("avatar", seed).toString(36)}-${initials(name)}.svg`;
}

function demoVisualMedia(
  guid: string,
  kind: MessageKind,
  category: ContentCategory | null,
): ProviderVisualMedia[] {
  const seed = hashSeed("media", guid);
  const item = (type: "PHOTO" | "VIDEO", i: number): ProviderVisualMedia => ({
    mediaUrl: `${DEMO_MEDIA_PATH}/${type.toLowerCase()}-${hashSeed(seed, i).toString(36)}.svg`,
    mediaType: type,
  });
  if (kind === "DM") {
    // The doc: DM media URLs are nonfunctional. Some demo DMs carry a photo
    // with no usable URL, so the inbox shows its placeholder.
    return seed % 4 === 0 ? [{ mediaUrl: null, mediaType: "PHOTO" }] : [];
  }
  if (category === "PHOTO") return [item("PHOTO", 0)];
  if (category === "VIDEO") return [item("VIDEO", 0)];
  if (category === "ALBUM") return [0, 1, 2].map((i) => item("PHOTO", i));
  return [];
}

interface Build {
  profile: ProfileContext;
  type: PostType;
  guid: string;
  createdTime: Date;
  rng: Random;
  sentByProfile: boolean;
  text: string | null;
  author?: ReturnType<typeof person>;
  parentGuid?: string | null;
  rating?: number;
}

/** Assembles a message, filling only the fields the doc lists for the network. */
export function buildMessage(b: Build): ProviderMessage {
  const network = b.profile.network;
  const kind = POST_TYPES[b.type].kind;
  const fromName = b.sentByProfile ? b.profile.name : (b.author?.name ?? null);
  const fromScreenName = b.sentByProfile
    ? b.profile.nativeName
    : (b.author?.screenName ?? null);
  const isOwnPost = b.sentByProfile && (kind === "POST" || kind === "AD");
  const category = contentCategoryFor(b.type, b.rng);
  return {
    guid: b.guid,
    postType: b.type,
    contentCategory: category,
    text: hasMessageField(network, "text") ? b.text : null,
    title:
      isOwnPost &&
      hasMessageField(network, "title") &&
      (network === "YOUTUBE" || b.rng.chance(0.3))
        ? b.rng.pick(POST_TITLES)
        : null,
    // Demo messages exist nowhere on the network, so they have no link.
    permaLink: null,
    fromGuid: b.sentByProfile
      ? profileGuid(b.profile)
      : (b.author?.guid ?? null),
    fromName: hasMessageField(network, "from.name") ? fromName : null,
    fromScreenName: hasMessageField(network, "from.screen_name")
      ? fromScreenName
      : null,
    fromProfilePicture: hasMessageField(network, "from.profile_picture")
      ? demoPicture(
          b.sentByProfile ? profileGuid(b.profile) : (b.author?.guid ?? b.guid),
          fromName,
        )
      : null,
    createdTime: b.createdTime,
    languageCode: b.sentByProfile ? "en" : b.rng.pick(LANGUAGES),
    hashtags:
      isOwnPost && hasMessageField(network, "hashtags")
        ? [b.rng.pick(HASHTAGS), b.rng.pick(HASHTAGS)].filter(
            (v, i, a) => a.indexOf(v) === i,
          )
        : [],
    clickthroughLink:
      isOwnPost &&
      hasMessageField(network, "clickthrough_link") &&
      (category === "LINK" || network === "PINTEREST")
        ? {
            name: "Read more",
            long: `https://example.com/${b.guid.slice(-12)}`,
          }
        : null,
    reviewRatings:
      kind === "REVIEW" &&
      hasMessageField(network, "review_ratings") &&
      b.rating
        ? [{ value: b.rating, scale: 5 }]
        : null,
    isBoosted:
      isOwnPost && hasMessageField(network, "is_boosted")
        ? b.rng.chance(0.15)
        : null,
    pinterestBoardName:
      isOwnPost && hasMessageField(network, "pinterest.board_name")
        ? b.rng.pick(PINTEREST_BOARDS)
        : null,
    visualMedia: hasMessageField(network, "visual_media")
      ? demoVisualMedia(b.guid, kind, category)
      : [],
    parentGuid: b.parentGuid ?? null,
    sentByProfile: b.sentByProfile,
  };
}

function inboundTypes(network: Network, kind: MessageKind): PostType[] {
  return postTypesFor(network, kind);
}

/** Inbound posts by others that mention the profile on networks with only a POST type (X, Bluesky). */
function mentionPostType(network: Network): PostType | null {
  if (network === "TWITTER") return "TWEET";
  if (network === "BLUESKY") return "BLUESKY_POST";
  return null;
}

function fill(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? "");
}

/** All demo messages for one profile on one UTC day. */
export function demoMessagesForDay(
  profile: ProfileContext,
  day: Date,
): ProviderMessage[] {
  const date = dayKey(day);
  const rng = createRandom(
    hashSeed("messages", profile.network, profile.nativeId, date),
  );
  const dayStart = new Date(`${date}T00:00:00.000Z`).getTime();
  const at = (minMinute = 0) =>
    new Date(dayStart + rng.int(minMinute, 24 * 60 - 1) * 60_000);
  const handle = profile.nativeName ?? "brand";
  const network = profile.network;
  const out: ProviderMessage[] = [];
  let seq = 0;
  const guid = () =>
    `${profileGuid(profile)}_${date.replaceAll("-", "")}_${(seq += 1)}`;

  // The profile's own posts (and the occasional ad).
  const postTypes = postTypesFor(network, "POST");
  const ownPosts: ProviderMessage[] = [];
  if (postTypes.length > 0) {
    const count = rng.weighted([0, 1, 2], [4, 5, 1]);
    for (let i = 0; i < count; i += 1) {
      const type = rng.weighted(
        postTypes,
        postTypes.map((_, idx) => (idx === 0 ? 6 : 1)),
      );
      ownPosts.push(
        buildMessage({
          profile,
          type,
          guid: guid(),
          createdTime: at(),
          rng,
          sentByProfile: true,
          text: rng.pick(POST_TEXTS),
        }),
      );
    }
  }
  const adTypes = postTypesFor(network, "AD");
  if (adTypes.length > 0 && rng.chance(0.08)) {
    ownPosts.push(
      buildMessage({
        profile,
        type: rng.pick(adTypes),
        guid: guid(),
        createdTime: at(),
        rng,
        sentByProfile: true,
        text: rng.pick(POST_TEXTS),
      }),
    );
  }
  out.push(...ownPosts);

  const inbound: ProviderMessage[] = [];
  // Some time after `message`, still on the same day.
  const after = (message: ProviderMessage) =>
    new Date(
      Math.min(
        message.createdTime.getTime() + rng.int(5, 600) * 60_000,
        dayStart + DAY_MS - 60_000,
      ),
    );
  const add = (type: PostType, text: string, extra: Partial<Build> = {}) => {
    const message = buildMessage({
      profile,
      type,
      guid: guid(),
      createdTime: at(),
      rng,
      sentByProfile: false,
      text,
      author: person(rng),
      ...extra,
    });
    inbound.push(message);
    return message;
  };

  // Comments on the day's own posts.
  const commentTypes = inboundTypes(network, "COMMENT");
  for (const post of ownPosts) {
    if (commentTypes.length === 0) break;
    const count = rng.int(0, 3);
    for (let i = 0; i < count; i += 1) {
      const type =
        POST_TYPES[post.postType].kind === "AD"
          ? (commentTypes.find((t) => t.includes("AD")) ?? commentTypes[0])
          : (commentTypes.find((t) => !t.includes("AD")) ?? commentTypes[0]);
      add(type, rng.pick(COMMENT_TEXTS), {
        parentGuid: post.guid,
        createdTime: after(post),
      });
    }
  }
  // Threads replies on own posts.
  if (network === "THREADS") {
    for (const post of ownPosts) {
      if (rng.chance(0.6))
        add("THREADS_REPLY", rng.pick(COMMENT_TEXTS), {
          parentGuid: post.guid,
          createdTime: after(post),
        });
    }
  }

  // Direct messages.
  const dmTypes = inboundTypes(network, "DM");
  if (dmTypes.length > 0) {
    const count =
      network === "WHATSAPP"
        ? rng.int(1, 4)
        : rng.weighted([0, 1, 2], [5, 4, 1]);
    for (let i = 0; i < count; i += 1) add(dmTypes[0], rng.pick(DM_TEXTS));
  }

  // Mentions.
  const mentionTypes = inboundTypes(network, "MENTION");
  const mentionPost = mentionPostType(network);
  if ((mentionTypes.length > 0 || mentionPost) && rng.chance(0.45)) {
    const type =
      mentionTypes.length > 0
        ? rng.pick(mentionTypes)
        : (mentionPost as PostType);
    add(type, fill(rng.pick(MENTION_TEXTS), { handle }));
  }

  // Reviews (app stores get the most).
  const reviewTypes = inboundTypes(network, "REVIEW");
  if (reviewTypes.length > 0) {
    const appStore =
      network === "APPLE_APPSTORE" || network === "GOOGLE_PLAYSTORE";
    const count = appStore ? rng.int(0, 3) : rng.chance(0.35) ? 1 : 0;
    for (let i = 0; i < count; i += 1) {
      const review = rng.pick(REVIEW_TEXTS);
      add(reviewTypes[0], review.text, { rating: review.stars });
    }
  }

  // Follower alerts.
  for (const type of inboundTypes(network, "ALERT")) {
    if (rng.chance(0.5)) {
      const author = person(rng);
      add(type, fill(ALERT_TEXTS[0], { name: author.name }), { author });
    }
  }
  out.push(...inbound);

  // The profile answers about a third of what can be answered, a bit later.
  for (const message of inbound) {
    const replyType = replyPostTypeFor(message.postType);
    if (!replyType || !rng.chance(0.35)) continue;
    const delay = rng.int(10, 240) * 60_000;
    out.push(
      buildMessage({
        profile,
        type: replyType,
        guid: guid(),
        createdTime: new Date(
          Math.min(
            message.createdTime.getTime() + delay,
            dayStart + DAY_MS - 60_000,
          ),
        ),
        rng,
        sentByProfile: true,
        text: fill(rng.pick(REPLY_TEXTS), {
          name: message.fromName?.split(" ")[0] ?? "there",
        }),
        parentGuid: message.guid,
      }),
    );
  }

  return out.sort((a, b) => a.createdTime.getTime() - b.createdTime.getTime());
}

/** Demo messages created in [since, until). */
export function demoMessagesBetween(
  profile: ProfileContext,
  since: Date,
  until: Date,
): ProviderMessage[] {
  const out: ProviderMessage[] = [];
  const first = new Date(`${dayKey(since)}T00:00:00.000Z`);
  for (let t = first.getTime(); t < until.getTime(); t += DAY_MS) {
    for (const message of demoMessagesForDay(profile, new Date(t))) {
      const time = message.createdTime.getTime();
      if (time >= since.getTime() && time < until.getTime()) out.push(message);
    }
  }
  // A reply whose parent fell outside the window keeps parentGuid; the
  // service links it only if the parent is stored.
  return out;
}
