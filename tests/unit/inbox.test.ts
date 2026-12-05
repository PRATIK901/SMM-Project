// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { Network } from "@/generated/prisma/enums";
import { activityMetadata, formatElapsed } from "@/lib/inbox/activity";
import { inboxFiltersSchema, inboxFiltersToParams } from "@/lib/inbox/filters";
import { replySchema, tagMessagesSchema } from "@/lib/inbox/schemas";
import { demoProvider } from "@/providers/demo/demo-provider";
import { demoMediaSvg } from "@/providers/demo/media";
import { demoMessagesBetween } from "@/providers/demo/messages";
import {
  hasMessageField,
  MESSAGE_FIELD_NETWORKS,
  NETWORKS,
  POST_TYPES,
} from "@/providers/networks";

import { REFERENCE_DOC_PATH } from "../helpers/reference-metrics";

const DOC = readFileSync(REFERENCE_DOC_PATH, "utf8");

/** Network names as the doc's Message Fields table spells them. */
const DOC_NETWORKS: Record<string, Network> = {
  X: "TWITTER",
  Facebook: "FACEBOOK",
  Instagram: "INSTAGRAM",
  LinkedIn: "LINKEDIN",
  YouTube: "YOUTUBE",
  Pinterest: "PINTEREST",
  TikTok: "TIKTOK",
  "Google My Business": "GOOGLE_MY_BUSINESS",
  GoogleMyBusiness: "GOOGLE_MY_BUSINESS",
  Whatsapp: "WHATSAPP",
  AppleAppStore: "APPLE_APPSTORE",
  GooglePlayStore: "GOOGLE_PLAYSTORE",
  Threads: "THREADS",
  Bluesky: "BLUESKY",
};

/** The networks the doc's Message Fields table lists for one field. */
function docFieldNetworks(field: string): Network[] {
  const lines = DOC.split(/\r?\n/);
  const start = lines.indexOf("Message Fields");
  const end = lines.indexOf("Listening Message Fields");
  const at = lines.findIndex(
    (line, i) => i > start && i < end && line.startsWith(`${field}\t`),
  );
  expect(at).toBeGreaterThan(start);
  const networks: Network[] = [];
  for (const line of lines.slice(at + 1)) {
    const name = line.split("\t")[0]!;
    if (!(name in DOC_NETWORKS)) break;
    networks.push(DOC_NETWORKS[name]!);
    if (line.includes("\t")) break; // the last network line carries the notes
  }
  return networks;
}

describe("message fields used by the inbox match the doc", () => {
  it.each(["from.profile_picture", "visual_media"] as const)("%s", (field) => {
    expect([...MESSAGE_FIELD_NETWORKS[field]].sort()).toEqual(
      docFieldNetworks(field).sort(),
    );
  });
});

describe("activity metadata (the doc's activity_metadata)", () => {
  const created = "2026-12-01T10:00:00.000Z";
  const at = (minutes: number) =>
    new Date(Date.parse(created) + minutes * 60_000).toISOString();

  it("takes the first of each action, with seconds elapsed", () => {
    const result = activityMetadata(created, [
      { type: "TAG", actionTime: at(30), actorName: "Bo" },
      { type: "REPLY", actionTime: at(90), actorName: "Ana" },
      { type: "TAG", actionTime: at(5), actorName: "Cy" },
      { type: "COMPLETE", actionTime: at(120), actorName: "Ana" },
    ]);
    expect(
      result.first.map((f) => [f.key, f.timeElapsed, f.actorName]),
    ).toEqual([
      ["first_reply", 5400, "Ana"],
      ["first_tag", 300, "Cy"],
      ["first_complete", 7200, "Ana"],
    ]);
    expect(result.lastUpdate?.toISOString()).toBe(at(120));
  });

  it("ignores the app's CASE action", () => {
    const result = activityMetadata(created, [
      { type: "CASE", actionTime: at(1), actorName: "Bo" },
    ]);
    expect(result).toEqual({ first: [], lastUpdate: null });
  });

  it("formats elapsed time", () => {
    expect([45, 600, 3600, 3900, 86_400, 90_000].map(formatElapsed)).toEqual([
      "45 s",
      "10 min",
      "1 h",
      "1 h 5 min",
      "1 d",
      "1 d 1 h",
    ]);
  });
});

describe("inbox filters", () => {
  it("reads comma-separated lists and defaults like the doc", () => {
    const parsed = inboxFiltersSchema.parse({
      postTypes: "TWEET, INSTAGRAM_DIRECT_MESSAGE",
      languages: "en,es",
    });
    expect(parsed.postTypes).toEqual(["TWEET", "INSTAGRAM_DIRECT_MESSAGE"]);
    expect(parsed.languages).toEqual(["en", "es"]);
    expect(parsed.sort).toBe("desc");
    expect(parsed.limit).toBe(50);
  });

  it("refuses post types outside the doc's table and limits over 100", () => {
    expect(inboxFiltersSchema.safeParse({ postTypes: "NOPE" }).success).toBe(
      false,
    );
    expect(inboxFiltersSchema.safeParse({ limit: "100" }).success).toBe(true);
    expect(inboxFiltersSchema.safeParse({ limit: "101" }).success).toBe(false);
  });

  it("refuses inverted date ranges", () => {
    expect(
      inboxFiltersSchema.safeParse({
        createdFrom: "2026-12-02T00:00:00Z",
        createdBefore: "2026-12-01T00:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("round-trips through query parameters", () => {
    const params = inboxFiltersToParams({
      postTypes: ["TWEET", "RETWEET"],
      createdFrom: new Date("2026-12-01T00:00:00Z"),
      tagIds: [],
      sort: "asc",
    });
    expect(params.toString()).toBe(
      "postTypes=TWEET%2CRETWEET&createdFrom=2026-12-01T00%3A00%3A00.000Z&sort=asc",
    );
    expect(inboxFiltersSchema.parse(Object.fromEntries(params))).toMatchObject({
      postTypes: ["TWEET", "RETWEET"],
      createdFrom: new Date("2026-12-01T00:00:00Z"),
      sort: "asc",
    });
  });

  it("validates action inputs", () => {
    expect(
      replySchema.safeParse({ messageId: crypto.randomUUID(), text: "  " })
        .success,
    ).toBe(false);
    expect(
      tagMessagesSchema.safeParse({
        messageIds: Array.from({ length: 101 }, () => crypto.randomUUID()),
        tagIds: [crypto.randomUUID()],
      }).success,
    ).toBe(false);
  });
});

describe("demo media", () => {
  it("draws avatars, photos and videos only for well-formed names", () => {
    expect(demoMediaSvg("avatar-abc123-AL.svg")).toContain(">AL</text>");
    expect(demoMediaSvg("photo-abc123.svg")).toContain("<svg");
    expect(demoMediaSvg("video-abc123.svg")).toContain("<path");
    for (const bad of [
      "photo-abc.png",
      "avatar-x-<script>.svg",
      "../secret.svg",
      "other-abc.svg",
    ]) {
      expect(demoMediaSvg(bad)).toBeNull();
    }
  });

  it("demo messages carry pictures and media only where the doc lists them", () => {
    const since = new Date("2026-11-01T00:00:00Z");
    const until = new Date("2026-12-01T00:00:00Z");
    for (const network of NETWORKS) {
      const messages = demoMessagesBetween(
        {
          network,
          nativeId: "123456789",
          name: "Northwind",
          nativeName: "northwind",
          credentials: null,
        },
        since,
        until,
      );
      for (const m of messages) {
        if (!hasMessageField(network, "from.profile_picture")) {
          expect(m.fromProfilePicture).toBeNull();
        }
        if (!hasMessageField(network, "visual_media")) {
          expect(m.visualMedia).toEqual([]);
        }
        if (POST_TYPES[m.postType].kind === "DM") {
          // The doc: DM media URLs don't work, so demo DMs have none.
          expect(m.visualMedia.every((v) => v.mediaUrl === null)).toBe(true);
        }
      }
    }
  });

  it("some demo DMs carry media without a URL, to show the placeholder", () => {
    const messages = demoMessagesBetween(
      {
        network: "WHATSAPP",
        nativeId: "123456789",
        name: "Northwind",
        nativeName: "northwind",
        credentials: null,
      },
      new Date("2026-10-01T00:00:00Z"),
      new Date("2026-12-01T00:00:00Z"),
    );
    expect(
      messages.some(
        (m) => m.visualMedia.length > 0 && m.visualMedia[0]!.mediaUrl === null,
      ),
    ).toBe(true);
  });

  it("the Demo provider still can't like (nothing is faked)", () => {
    expect(demoProvider.capabilities("INSTAGRAM").likeMessage).toBe(false);
  });
});
