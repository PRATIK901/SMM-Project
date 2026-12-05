/**
 * Demo Listening data: messages for a topic, with sentiment, language and
 * engagement. Stable per topic seed and day.
 */
import type { ListeningNetwork, Sentiment } from "@/generated/prisma/enums";

import { FIRST_NAMES, LANGUAGES, LAST_NAMES } from "./fixtures";
import { createRandom, hashSeed } from "./random";

export const LISTENING_NETWORKS = [
  "FACEBOOK",
  "INSTAGRAM",
  "LINKEDIN",
  "YOUTUBE",
  "TIKTOK",
  "BLUESKY",
  "TUMBLR",
  "WWW",
] as const satisfies readonly ListeningNetwork[];

export interface DemoListeningMessage {
  guid: string;
  network: ListeningNetwork;
  createdTime: Date;
  text: string;
  fromName: string;
  fromScreenName: string;
  fromFollowersCount: number;
  hashtags: string[];
  keywords: string[];
  sentiment: Sentiment;
  /** Doc: between 1 and -1, consistent with `sentiment`. */
  sentimentRaw: number;
  language: string;
  locationCountry: string;
  likes: number;
  replies: number;
  sharesCount: number;
  engagements: number;
  impressions: number;
  /** Index into the topic's themes this message belongs to. */
  themeIndex: number;
}

const OPINIONS: Record<
  Exclude<Sentiment, "UNCLASSIFIED">,
  readonly string[]
> = {
  POSITIVE: [
    "Honestly {kw} has been a game changer for my mornings.",
    "Really impressed with {kw} lately, great work.",
    "Love how {kw} keeps getting better.",
  ],
  NEUTRAL: [
    "Has anyone compared {kw} with the alternatives?",
    "Reading about {kw} this week. Thoughts?",
    "New article on {kw} trends for next year.",
  ],
  NEGATIVE: [
    "Not a fan of the recent changes to {kw}.",
    "{kw} prices keep going up, not great.",
    "Had a frustrating experience with {kw} today.",
  ],
};

const COUNTRIES = ["US", "GB", "IN", "DE", "BR", "CA", "AU", "FR"] as const;

export function demoListeningMessages(
  topicSeed: string,
  keywords: readonly string[],
  themeCount: number,
  since: Date,
  until: Date,
): DemoListeningMessage[] {
  const out: DemoListeningMessage[] = [];
  const first = Date.parse(`${since.toISOString().slice(0, 10)}T00:00:00Z`);
  for (let day = first; day < until.getTime(); day += 86_400_000) {
    const date = new Date(day).toISOString().slice(0, 10);
    const rng = createRandom(hashSeed("listening", topicSeed, date));
    const count = rng.int(2, 7);
    for (let i = 0; i < count; i += 1) {
      const createdTime = new Date(day + rng.int(0, 1439) * 60_000);
      if (createdTime < since || createdTime >= until) continue;
      const sentiment = rng.weighted(
        ["POSITIVE", "NEUTRAL", "NEGATIVE"] as const,
        [5, 3, 2],
      );
      const sentimentRaw =
        sentiment === "POSITIVE"
          ? rng.float(0.2, 1)
          : sentiment === "NEGATIVE"
            ? rng.float(-1, -0.2)
            : rng.float(-0.19, 0.19);
      const keyword = rng.pick(keywords);
      const firstName = rng.pick(FIRST_NAMES);
      const last = rng.pick(LAST_NAMES);
      const likes = rng.int(0, 400);
      const replies = rng.int(0, 40);
      const shares = rng.int(0, 60);
      out.push({
        guid: `demo_listening_${hashSeed(topicSeed)}_${date.replaceAll("-", "")}_${i}`,
        network: rng.pick(LISTENING_NETWORKS),
        createdTime,
        text: rng.pick(OPINIONS[sentiment]).replace("{kw}", keyword),
        fromName: `${firstName} ${last}`,
        fromScreenName: `${firstName}${last}`.toLowerCase(),
        fromFollowersCount: rng.int(20, 50_000),
        hashtags: [keyword.replace(/\s+/g, "").toLowerCase()],
        keywords: [keyword],
        sentiment,
        sentimentRaw: Math.round(sentimentRaw * 1000) / 1000,
        language: rng.pick(LANGUAGES),
        locationCountry: rng.pick(COUNTRIES),
        likes,
        replies,
        sharesCount: shares,
        engagements: likes + replies + shares,
        impressions: (likes + replies + shares) * rng.int(8, 40),
        themeIndex: rng.int(0, Math.max(0, themeCount - 1)),
      });
    }
  }
  return out;
}
