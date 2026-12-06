import "server-only";

import { addDays, subDays } from "date-fns";

import type {
  CasePriority,
  CaseStatus,
  CaseType,
  Network,
} from "@/generated/prisma/enums";
import { LISTENING_NETWORKS } from "@/lib/listening/fields";
import { profileGuid } from "@/providers/demo/messages";
import {
  NETWORKS,
  postTypesFor,
  PUBLISHING_NETWORKS,
} from "@/providers/networks";
import { DEMO_PROVIDER_KEY, demoProvider } from "@/providers/registry";
import { getDb } from "@/server/db";
import {
  countDemoProfiles,
  createCaseForMessages,
  createDemoGroup,
  createPlannedPost,
  createPublishedPosts,
  deleteDemoData,
  findDemoGroup,
  listMessagesForProfiles,
} from "@/server/repositories/demo-data";
import {
  countTopics,
  createTopic,
  lockTopicLimit,
  type TopicDefinition,
} from "@/server/repositories/listening";
import {
  countActiveProfiles,
  createProfiles,
  lockProfileLimit,
} from "@/server/repositories/social-profiles";
import { UserError } from "@/server/user-error";

import { type Actor, audit } from "./actor";
import { collectTopic } from "./listening/collect";
import { profileLimitMessage } from "./profiles/connection";
import { syncProfile } from "./profiles/sync";

export const DEMO_HISTORY_DAYS = 90;
export const DEMO_GROUP_NAME = "Demo data";

export type LoadDemoDataResult =
  | { status: "already_loaded" }
  | {
      status: "loaded";
      profiles: number;
      /** Networks left out because of the plan's profile limit. */
      skippedNetworks: Network[];
    };

const CASE_SHAPES: {
  type: CaseType;
  priority: CasePriority;
  status: CaseStatus;
}[] = [
  { type: "SUPPORT", priority: "HIGH", status: "OPEN" },
  { type: "QUESTION", priority: "MEDIUM", status: "OPEN" },
  { type: "FEEDBACK", priority: "LOW", status: "ON_HOLD" },
  { type: "SUPPORT", priority: "CRITICAL", status: "OPEN" },
  { type: "LEAD", priority: "MEDIUM", status: "CLOSED" },
  { type: "GENERAL", priority: "UNDEFINED", status: "CLOSED" },
];

const DEMO_TOPICS: Omit<TopicDefinition, "groupId">[] = [
  {
    name: "Brand mentions",
    topicType: "BRAND_HEALTH",
    description: "What people say about our brands.",
    keywords: ["Northwind Coffee", "Lumen & Co", "Harbor Bikes"],
    keywordMode: "ANY",
    excludeTerms: ["giveaway"],
    networks: [...LISTENING_NETWORKS],
    themeGroups: [
      {
        name: "Conversation drivers",
        themes: [
          { name: "Product quality", keywords: ["quality", "taste"] },
          { name: "Customer service", keywords: ["service", "staff"] },
          { name: "Pricing", keywords: ["price", "prices", "value"] },
        ],
      },
    ],
  },
  {
    name: "Coffee industry",
    topicType: "INDUSTRY_INSIGHTS",
    description: "Trends in specialty coffee.",
    keywords: ["specialty coffee", "cold brew", "oat milk"],
    keywordMode: "ANY",
    excludeTerms: [],
    networks: ["INSTAGRAM", "TIKTOK", "YOUTUBE", "BLUESKY", "WWW"],
    themeGroups: [
      {
        name: "Trends",
        themes: [
          { name: "Sustainability", keywords: ["sustainable", "compostable"] },
          { name: "New drinks", keywords: ["seasonal menu", "new flavour"] },
          { name: "Home brewing", keywords: ["home brewing", "grinder"] },
        ],
      },
    ],
  },
];

/**
 * The two demo listening topics (the doc's BRAND_HEALTH and
 * INDUSTRY_INSIGHTS types), as many as the plan's topic limit leaves room
 * for, filled from the Demo listening source over the demo history.
 */
async function createDemoTopics(
  actor: Actor,
  groupId: string,
  since: Date,
  now: Date,
) {
  const workspaceId = actor.workspaceId;
  const ids = await getDb().$transaction(async (tx) => {
    const limit = await lockTopicLimit(workspaceId, tx);
    const room =
      limit === null
        ? DEMO_TOPICS.length
        : Math.max(0, limit - (await countTopics(workspaceId, tx)));
    const out: string[] = [];
    for (const topic of DEMO_TOPICS.slice(0, room)) {
      const created = await createTopic(
        workspaceId,
        { ...topic, groupId, availabilityTime: since },
        tx,
      );
      out.push(created.id);
    }
    return out;
  });
  await Promise.all(
    ids.map((id) => collectTopic(workspaceId, id, now, { since })),
  );
}

/** Up to three profiles for the `index`th planned post, rotating through all. */
function pickProfiles(ids: string[], index: number): string[] {
  const count = Math.min(ids.length, 3);
  return Array.from(
    { length: count },
    (_, i) => ids[(index * 2 + i) % ids.length],
  );
}

/** Runs `fn` over items, at most `limit` at a time. */
async function inBatches<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<unknown>,
) {
  for (let i = 0; i < items.length; i += limit) {
    await Promise.all(items.slice(i, i + limit).map(fn));
  }
}

/**
 * "Load demo data": one demo profile per network (as many as the plan
 * allows), 90 days of messages and metrics, published, scheduled and draft
 * posts, a few cases and two listening topics, all in a "Demo data" group.
 * Idempotent: does nothing if demo data is already loaded.
 */
export async function loadDemoData(
  actor: Actor,
  now: Date = new Date(),
): Promise<LoadDemoDataResult> {
  const workspaceId = actor.workspaceId;

  const setup = await getDb().$transaction(
    async (tx) => {
      const limit = await lockProfileLimit(workspaceId, tx);
      if (await findDemoGroup(workspaceId, tx)) return null;
      const room =
        limit === null
          ? NETWORKS.length
          : Math.max(0, limit - (await countActiveProfiles(workspaceId, tx)));
      if (room === 0 && limit !== null)
        throw new UserError(profileLimitMessage(limit));

      const networks = NETWORKS.slice(0, room);
      const group = await createDemoGroup(workspaceId, DEMO_GROUP_NAME, tx);
      const found = await Promise.all(
        networks.map(
          async (network) =>
            (
              await demoProvider.completeConnect({
                network,
                code: workspaceId,
                redirectUri: "",
              })
            ).profiles[0],
        ),
      );
      const profiles = await createProfiles(
        workspaceId,
        found.map((p) => ({
          networkType: p.network,
          name: p.name,
          nativeName: p.nativeName,
          nativeId: p.nativeId,
          providerKey: DEMO_PROVIDER_KEY,
          address: p.address,
          storeCode: p.storeCode,
          demoData: true,
        })),
        [group.id],
        tx,
      );
      const skippedNetworks = NETWORKS.slice(room);
      await audit(
        tx,
        actor,
        "demo_data.loaded",
        { type: "group", id: group.id },
        {
          profiles: profiles.length,
          skippedNetworks,
        },
      );
      return { groupId: group.id, profiles, skippedNetworks };
    },
    { timeout: 30_000 },
  );
  if (!setup) return { status: "already_loaded" };

  const since = subDays(now, DEMO_HISTORY_DAYS);
  // History (messages and metrics, through the Demo provider) and the
  // listening topics don't depend on each other: load them side by side.
  await Promise.all([
    inBatches(setup.profiles, 5, (p) =>
      syncProfile(workspaceId, p.id, { since, now }),
    ),
    createDemoTopics(actor, setup.groupId, since, now),
  ]);

  const ownGuid = (p: { networkType: Network; nativeId: string }) =>
    profileGuid({ network: p.networkType, nativeId: p.nativeId });

  // Published posts: the three newest own posts of each publishing profile.
  const publishing = setup.profiles.filter((p) =>
    PUBLISHING_NETWORKS.includes(p.networkType),
  );
  if (publishing.length > 0) {
    const own = await listMessagesForProfiles(workspaceId, {
      profileIds: publishing.map((p) => p.id),
      postTypes: publishing.flatMap((p) => postTypesFor(p.networkType, "POST")),
      fromGuids: publishing.map(ownGuid),
      take: 2_000,
    });
    const newest = publishing.flatMap((p) =>
      own.filter((m) => m.profileId === p.id).slice(0, 3),
    );
    await getDb().$transaction(
      (tx) =>
        createPublishedPosts(
          workspaceId,
          {
            groupId: setup.groupId,
            createdById: actor.userId,
            messages: newest.map((m) => ({
              profileId: m.profileId,
              messageId: m.id,
              text: m.text,
              publishedAt: m.createdTime,
            })),
          },
          tx,
        ),
      { timeout: 30_000 },
    );

    // Scheduled posts (next days, 10:00 UTC) and a draft.
    const ids = publishing.map((p) => p.id);
    const plans = [
      {
        text: "Our winter collection lands next week. Set a reminder!",
        days: 1,
      },
      { text: "Join our live Q&A this Thursday at 6pm.", days: 3 },
      { text: "Five ways our customers use us every day (thread).", days: 6 },
      { text: "Draft: holiday opening hours announcement.", days: null },
    ];
    await Promise.all(
      plans.map((plan, index) => {
        const day = plan.days === null ? null : addDays(now, plan.days);
        return createPlannedPost(workspaceId, {
          groupId: setup.groupId,
          profileIds: pickProfiles(ids, index),
          text: plan.text,
          createdById: actor.userId,
          scheduledTime: day
            ? new Date(`${day.toISOString().slice(0, 10)}T10:00:00.000Z`)
            : null,
        });
      }),
    );
  }

  // Cases: the newest DM or review of each profile, until six are made.
  const sources = setup.profiles.flatMap((p) =>
    [
      ...postTypesFor(p.networkType, "DM"),
      ...postTypesFor(p.networkType, "REVIEW"),
    ].map((type) => ({ profile: p, type })),
  );
  const inbound =
    sources.length === 0
      ? []
      : await listMessagesForProfiles(workspaceId, {
          profileIds: [...new Set(sources.map((s) => s.profile.id))],
          postTypes: [...new Set(sources.map((s) => s.type))],
          take: 2_000,
        });
  const picks = sources
    .map((s) => ({
      profile: s.profile,
      message: inbound.find(
        (m) => m.profileId === s.profile.id && m.postType === s.type,
      ),
    }))
    .filter((s) => s.message !== undefined)
    .slice(0, CASE_SHAPES.length);
  await Promise.all(
    picks.map(({ profile, message }, i) =>
      createCaseForMessages(workspaceId, {
        groupId: setup.groupId,
        ...CASE_SHAPES[i],
        createdById: actor.userId,
        createdTime: message!.createdTime,
        latestActivityTime: message!.createdTime,
        receivedMessageId: message!.id,
        sentMessageIds: message!.replies
          .filter((r) => r.fromGuid === ownGuid(profile))
          .map((r) => r.id),
      }),
    ),
  );

  return {
    status: "loaded",
    profiles: setup.profiles.length,
    skippedNetworks: setup.skippedNetworks,
  };
}

/** "Clear demo data": removes only what loadDemoData created. */
export async function clearDemoData(actor: Actor) {
  return getDb().$transaction(
    async (tx) => {
      const removed = await deleteDemoData(actor.workspaceId, tx);
      if (!removed.group && removed.profiles === 0) return removed;
      await audit(
        tx,
        actor,
        "demo_data.cleared",
        { type: "workspace", id: actor.workspaceId },
        {
          profiles: removed.profiles,
          cases: removed.cases,
        },
      );
      return removed;
    },
    { timeout: 60_000 },
  );
}

/** What the Home page needs to offer Load / Clear. */
export async function demoDataStatus(workspaceId: string) {
  const [group, demoProfiles, activeProfiles] = await Promise.all([
    findDemoGroup(workspaceId),
    countDemoProfiles(workspaceId),
    countActiveProfiles(workspaceId),
  ]);
  return {
    loaded: group !== null || demoProfiles > 0,
    activeProfiles,
  };
}
