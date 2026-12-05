/**
 * Demo provider: implements the SocialProvider contract with stable fake
 * data and no network calls, for every network in our enum.
 *
 * Its capabilities follow the reference doc, so the UI behaves as it will
 * with real networks:
 * - publish / uploadMedia: only the doc's publishing networks;
 * - sendReply: networks whose Post Types table has a reply, comment or DM
 *   type (not Pinterest or Bluesky);
 * - likeMessage: off everywhere until a network's official docs say
 *   otherwise (product decision);
 * - metrics: networks with plain-count metric keys in the doc;
 * - refreshCredentials: off (demo profiles have no tokens).
 * Calling an unsupported method throws UnsupportedCapabilityError: nothing
 * is faked.
 */
import { randomUUID } from "node:crypto";

import type { Network } from "@/generated/prisma/enums";

import { UnsupportedCapabilityError } from "../errors";
import {
  NETWORKS,
  POST_TYPES,
  postTypesFor,
  PROFILE_METADATA_NETWORKS,
  PUBLISHING_NETWORKS,
  replyPostTypeFor,
} from "../networks";
import type {
  Capabilities,
  Capability,
  DailyProfileMetrics,
  ProfileContext,
  SocialProvider,
} from "../types";
import { DEMO_ADDRESSES, DEMO_BRANDS, demoProfileName } from "./fixtures";
import { buildMessage, demoMessagesBetween } from "./messages";
import {
  demoPostMetricKeys,
  demoPostMetrics,
  demoProfileMetricKeys,
  demoProfileMetricsForDay,
} from "./metrics";
import { createRandom, hashSeed } from "./random";

export const DEMO_PROVIDER_KEY = "demo";

function supportsReply(network: Network): boolean {
  return (Object.keys(POST_TYPES) as (keyof typeof POST_TYPES)[]).some(
    (type) => POST_TYPES[type].network === network && replyPostTypeFor(type),
  );
}

export function demoCapabilities(network: Network): Capabilities {
  return {
    connect: true,
    refreshCredentials: false,
    listProfiles: true,
    publish: PUBLISHING_NETWORKS.includes(network),
    uploadMedia: PUBLISHING_NETWORKS.includes(network),
    fetchMessages: true,
    sendReply: supportsReply(network),
    likeMessage: false,
    fetchProfileMetrics: demoProfileMetricKeys(network).length > 0,
    fetchPostMetrics: demoPostMetricKeys(network).length > 0,
  };
}

function assertSupported(network: Network, capability: Capability) {
  if (!demoCapabilities(network)[capability]) {
    throw new UnsupportedCapabilityError(network, capability);
  }
}

/** Days from start to end inclusive ("YYYY-MM-DD"). */
function eachDay(start: string, end: string): string[] {
  const days: string[] = [];
  for (
    let t = Date.parse(`${start}T00:00:00Z`);
    t <= Date.parse(`${end}T00:00:00Z`);
    t += 86_400_000
  ) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }
  return days;
}

/** Day number since a fixed epoch, so follower growth is stable per date. */
function dayIndex(date: string): number {
  return Math.floor(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse("2026-01-01T00:00:00Z")) /
      86_400_000,
  );
}

export const demoProvider: SocialProvider = {
  key: DEMO_PROVIDER_KEY,

  capabilities: demoCapabilities,

  async startConnect() {
    return { kind: "immediate" };
  },

  /** `code` is a seed: the same seed always gives the same profile. */
  async completeConnect({ network, code }) {
    const rng = createRandom(hashSeed("profile", network, code));
    const brand = rng.pick(DEMO_BRANDS);
    const nativeId = String(rng.int(100_000_000, 999_999_999));
    const locationNetworks: readonly Network[] =
      PROFILE_METADATA_NETWORKS.address;
    return {
      credentials: null,
      profiles: [
        {
          network,
          nativeId,
          name: demoProfileName(network, brand),
          nativeName:
            network === "APPLE_APPSTORE" || network === "GOOGLE_PLAYSTORE"
              ? null
              : brand.handle,
          address: locationNetworks.includes(network)
            ? rng.pick(DEMO_ADDRESSES)
            : null,
          storeCode: locationNetworks.includes(network)
            ? `${rng.int(100, 999)}-${String.fromCharCode(65 + rng.int(0, 25))}`
            : null,
        },
      ],
    };
  },

  async refreshCredentials(profile) {
    assertSupported(profile.network, "refreshCredentials");
    return null;
  },

  async listProfiles(profile) {
    return [
      {
        network: profile.network,
        nativeId: profile.nativeId,
        name: profile.name,
        nativeName: profile.nativeName,
      },
    ];
  },

  async publish(profile, delivery) {
    assertSupported(profile.network, "publish");
    const rng = createRandom(
      hashSeed(
        "publish",
        profile.nativeId,
        delivery.scheduledTime.toISOString(),
      ),
    );
    const type = postTypesFor(profile.network, "POST")[0];
    const message = buildMessage({
      profile,
      type,
      guid: `demo_${profile.network.toLowerCase()}_${profile.nativeId}_pub_${randomUUID()}`,
      createdTime: new Date(),
      rng,
      sentByProfile: true,
      text: delivery.text,
    });
    return {
      ...message,
      contentCategory:
        message.contentCategory === null
          ? null
          : delivery.media.length > 1
            ? "ALBUM"
            : delivery.media.length === 1
              ? delivery.media[0]!.mediaType === "VIDEO"
                ? "VIDEO"
                : "PHOTO"
              : "TEXT",
    };
  },

  async uploadMedia(profile, media) {
    assertSupported(profile.network, "uploadMedia");
    return {
      nativeMediaId: `demo_media_${hashSeed(media.filename, media.sizeBytes, randomUUID())}`,
      expiresAt: null,
    };
  },

  async fetchMessages(profile, since, until) {
    return demoMessagesBetween(profile, since, until);
  },

  async sendReply(profile, reply) {
    assertSupported(profile.network, "sendReply");
    const type = replyPostTypeFor(reply.parentPostType);
    if (!type)
      throw new UnsupportedCapabilityError(profile.network, "sendReply");
    return buildMessage({
      profile,
      type,
      guid: `demo_${profile.network.toLowerCase()}_${profile.nativeId}_reply_${randomUUID()}`,
      createdTime: new Date(),
      rng: createRandom(hashSeed("reply", reply.parentGuid)),
      sentByProfile: true,
      text: reply.text,
      parentGuid: reply.parentGuid,
    });
  },

  async likeMessage(profile) {
    assertSupported(profile.network, "likeMessage");
  },

  async fetchProfileMetrics(profile, range): Promise<DailyProfileMetrics[]> {
    assertSupported(profile.network, "fetchProfileMetrics");
    return eachDay(range.start, range.end).map((date) => ({
      date,
      metrics: demoProfileMetricsForDay(
        profile.network,
        profile.nativeId,
        date,
        dayIndex(date),
      ),
    }));
  },

  async fetchPostMetrics(profile, messages) {
    assertSupported(profile.network, "fetchPostMetrics");
    return messages
      .filter((m) => ["POST", "AD"].includes(POST_TYPES[m.postType].kind))
      .map((m) => ({
        guid: m.guid,
        metrics: demoPostMetrics(profile.network, profile.nativeId, m),
      }));
  },
};

/** Every network the demo covers (all of them). */
export const DEMO_NETWORKS: readonly Network[] = NETWORKS;

export type { ProfileContext };
