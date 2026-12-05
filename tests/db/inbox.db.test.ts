/**
 * The shared inbox against the LIVE database (npm run test:db): the
 * doc-style filters, cursor paging, every action (each writes a
 * MessageAction and an audit entry), cases, the thread and activity
 * metadata in the detail pane, the live-update broadcast and its
 * authorization, and that nothing reaches another workspace.
 * Everything created here is deleted afterwards.
 */
import { randomUUID } from "node:crypto";

import { config } from "dotenv";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

config({ path: [".env.local", ".env"], quiet: true });
vi.setConfig({ testTimeout: 60_000 });

const { getDb } = await import("@/server/db");
const { UserError } = await import("@/server/user-error");
const { REAL_PROVIDERS, demoProvider } = await import("@/providers/registry");
const { upsertUserFromAuth } = await import("@/server/repositories/users");
const { createProfile } = await import("@/server/repositories/social-profiles");
const { storeProviderMessages } =
  await import("@/server/repositories/messages");
const { createWorkspaceForUser } = await import("@/server/services/onboarding");
const view = await import("@/server/services/inbox/view");
const inbox = await import("@/server/services/inbox/actions");
const { inboxFiltersSchema } = await import("@/lib/inbox/filters");

type Actor = import("@/server/services/actor").Actor;
type ProviderMessage = import("@/providers/types").ProviderMessage;

const run = randomUUID().slice(0, 8);
const FAKE_KEY = `inbox-fake-${run}`;
const T0 = new Date("2026-11-20T10:00:00.000Z");
const min = (n: number) => new Date(T0.getTime() + n * 60_000);
const created = { users: [] as string[], workspaces: [] as string[] };
const authIds = new Map<string, string>();

let A: Actor;
let B: Actor;
let groupA: string;
let groupA2: string;
let ig: string;
let fb: string;
let bProfile: string;
const ids: Record<string, string> = {};

async function makeActor(label: string): Promise<Actor> {
  const authUserId = randomUUID();
  const { user } = await upsertUserFromAuth({
    authUserId,
    email: `inbox-${label}-${run}@test.invalid`,
    name: `Inbox ${label}`,
  });
  created.users.push(user.id);
  authIds.set(user.id, authUserId);
  const workspace = await createWorkspaceForUser(user, {
    name: `Inbox ${label}`,
    timezone: "UTC",
  });
  created.workspaces.push(workspace.id);
  return { workspaceId: workspace.id, userId: user.id, role: "OWNER" };
}

function message(
  guid: string,
  over: Partial<ProviderMessage> & Pick<ProviderMessage, "postType">,
): ProviderMessage {
  return {
    guid: `${run}_${guid}`,
    contentCategory: "TEXT",
    text: `Text ${guid}`,
    title: null,
    permaLink: null,
    fromGuid: "user_1",
    fromName: "Ana Lima",
    fromScreenName: "analima",
    fromProfilePicture: null,
    createdTime: T0,
    languageCode: "en",
    hashtags: [],
    clickthroughLink: null,
    reviewRatings: null,
    isBoosted: null,
    pinterestBoardName: null,
    visualMedia: [],
    parentGuid: null,
    sentByProfile: false,
    ...over,
  };
}

const filters = (input: Record<string, unknown> = {}) =>
  inboxFiltersSchema.parse(input);

async function listAll(actor: Actor, input: Record<string, unknown> = {}) {
  const out: string[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 50; i++) {
    const page = await view.listInbox(
      actor.workspaceId,
      filters({ ...input, ...(cursor ? { cursor } : {}) }),
    );
    out.push(...page.data.map((m) => m.id));
    if (!page.paging) return out;
    cursor = page.paging.nextCursor;
  }
  throw new Error("Too many pages.");
}

async function refused(promise: Promise<unknown>, pattern?: RegExp) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(UserError);
  if (pattern) expect((error as Error).message).toMatch(pattern);
}

const actionsOf = (messageId: string) =>
  getDb().messageAction.findMany({
    where: { messageId },
    select: { type: true, actorId: true },
    orderBy: { actionTime: "asc" },
  });
const auditsOf = (actor: Actor, action: string) =>
  getDb().auditLog.findMany({
    where: { workspaceId: actor.workspaceId, action },
    select: { entityId: true, metadata: true },
  });

beforeAll(async () => {
  A = await makeActor("a");
  B = await makeActor("b");
  const db = getDb();
  groupA = (
    await db.group.create({
      data: { workspaceId: A.workspaceId, name: `Inbox ${run}` },
    })
  ).id;
  groupA2 = (
    await db.group.create({
      data: { workspaceId: A.workspaceId, name: `Inbox 2 ${run}` },
    })
  ).id;
  // Facebook through a fake adapter that can like (the Demo one can't).
  REAL_PROVIDERS.FACEBOOK = {
    ...demoProvider,
    key: FAKE_KEY,
    capabilities: (network) => ({
      ...demoProvider.capabilities(network),
      likeMessage: true,
    }),
    likeMessage: async () => {},
  };
  const profile = (
    workspaceId: string,
    networkType: "INSTAGRAM" | "FACEBOOK",
    providerKey: string,
    groupIds: string[],
  ) =>
    createProfile(workspaceId, {
      networkType,
      name: `${networkType} ${run}`,
      nativeName: "brand",
      nativeId: randomUUID(),
      providerKey,
      groupIds,
    });
  ig = (await profile(A.workspaceId, "INSTAGRAM", "demo", [groupA])).id;
  fb = (await profile(A.workspaceId, "FACEBOOK", FAKE_KEY, [groupA2])).id;
  bProfile = (await profile(B.workspaceId, "INSTAGRAM", "demo", [])).id;

  const igMessages = [
    message("post", {
      postType: "INSTAGRAM_MEDIA",
      createdTime: min(0),
      fromGuid: "brand_ig",
      sentByProfile: true,
      contentCategory: "PHOTO",
      visualMedia: [
        { mediaUrl: "/api/demo-media/photo-x1.svg", mediaType: "PHOTO" },
      ],
    }),
    message("comment", {
      postType: "INSTAGRAM_GRAPH_COMMENT",
      createdTime: min(1),
      parentGuid: `${run}_post`,
    }),
    message("dm", {
      postType: "INSTAGRAM_DIRECT_MESSAGE",
      createdTime: min(2),
      fromGuid: "user_2",
      fromName: "Bo Chen",
      languageCode: "es",
      visualMedia: [{ mediaUrl: null, mediaType: "PHOTO" }],
    }),
    // Three at the same time: paging must keep their order by id.
    ...[1, 2, 3].map((i) =>
      message(`tie${i}`, {
        postType: "INSTAGRAM_GRAPH_COMMENT",
        createdTime: min(10),
        fromGuid: `user_tie_${i}`,
      }),
    ),
  ];
  for (const [i, row] of (
    await storeProviderMessages(
      A.workspaceId,
      { id: ig, networkType: "INSTAGRAM" },
      igMessages,
    )
  ).entries()) {
    ids[igMessages[i]!.guid.slice(run.length + 1)] = row.id;
  }
  // storeProviderMessages returns only new rows, in input order per level.
  const byGuid = await db.message.findMany({
    where: { workspaceId: A.workspaceId },
    select: { id: true, guid: true },
  });
  for (const m of byGuid) ids[m.guid.slice(run.length + 1)] = m.id;

  await storeProviderMessages(
    A.workspaceId,
    { id: fb, networkType: "FACEBOOK" },
    [
      message("pm", {
        postType: "FACEBOOK_MESSENGER_PM",
        createdTime: min(5),
      }),
    ],
  );
  await storeProviderMessages(
    B.workspaceId,
    { id: bProfile, networkType: "INSTAGRAM" },
    [message("b-only", { postType: "INSTAGRAM_GRAPH_COMMENT" })],
  );
  for (const m of await db.message.findMany({
    where: { workspaceId: { in: [A.workspaceId, B.workspaceId] } },
    select: { id: true, guid: true },
  })) {
    ids[m.guid.slice(run.length + 1)] = m.id;
  }
}, 120_000);

afterAll(async () => {
  delete REAL_PROVIDERS.FACEBOOK;
  const db = getDb();
  await db.auditLog.deleteMany({ where: { actorId: { in: created.users } } });
  await db.workspace.deleteMany({ where: { id: { in: created.workspaces } } });
  await db.user.deleteMany({ where: { id: { in: created.users } } });
  await db
    .$executeRawUnsafe(
      `delete from realtime.messages where topic = any($1::text[])`,
      created.workspaces.map((w) => `inbox:${w}`),
    )
    .catch(() => undefined);
  await db.$disconnect();
}, 120_000);

describe("listing: sort and cursor paging", () => {
  it("pages newest first with no gaps or repeats, ties included", async () => {
    const all = await listAll(A, { limit: 2 });
    const expected = (
      await getDb().message.findMany({
        where: { workspaceId: A.workspaceId },
        orderBy: [{ createdTime: "desc" }, { id: "desc" }],
        select: { id: true },
      })
    ).map((m) => m.id);
    expect(all).toEqual(expected);
    expect(all).toHaveLength(7);
  });

  it("sorts oldest first too", async () => {
    const all = await listAll(A, { limit: 3, sort: "asc" });
    expect(all[0]).toBe(ids.post);
    expect(all).toHaveLength(7);
  });

  it("refuses an invalid cursor, or one from the other sort order", async () => {
    await refused(
      view.listInbox(A.workspaceId, filters({ cursor: "nonsense" })),
      /Invalid page cursor/,
    );
    const page = await view.listInbox(A.workspaceId, filters({ limit: 1 }));
    await refused(
      view.listInbox(
        A.workspaceId,
        filters({ limit: 1, sort: "asc", cursor: page.paging!.nextCursor }),
      ),
      /Invalid page cursor/,
    );
  });

  it("caps the page size at the doc's 100", () => {
    expect(inboxFiltersSchema.safeParse({ limit: 101 }).success).toBe(false);
    expect(filters().limit).toBe(50);
  });
});

describe("filters (the doc's Messages filters)", () => {
  const listIds = async (input: Record<string, unknown>) =>
    (await view.listInbox(A.workspaceId, filters(input))).data.map((m) => m.id);

  it("group: only its profiles' messages", async () => {
    const inGroup = await listIds({ groupId: groupA2 });
    expect(inGroup).toEqual([ids.pm]);
  });

  it("profiles must belong to the group", async () => {
    await refused(
      view.listInbox(
        A.workspaceId,
        filters({ groupId: groupA, profileIds: fb }),
      ),
      /must belong to the selected group/,
    );
    expect(await listIds({ groupId: groupA, profileIds: ig })).toHaveLength(6);
  });

  it("post type, language, sender and created time", async () => {
    expect(
      await listIds({
        postTypes: "INSTAGRAM_DIRECT_MESSAGE,FACEBOOK_MESSENGER_PM",
      }),
    ).toEqual([ids.pm, ids.dm]);
    expect(await listIds({ languages: "es" })).toEqual([ids.dm]);
    expect(await listIds({ fromGuids: "user_2" })).toEqual([ids.dm]);
    expect(
      await listIds({
        createdFrom: min(1).toISOString(),
        createdBefore: min(5).toISOString(),
      }),
    ).toEqual([ids.dm, ids.comment]);
  });

  it("refuses an action range before the created range (as the doc says)", () => {
    const parsed = inboxFiltersSchema.safeParse({
      createdFrom: min(5).toISOString(),
      actionSince: min(1).toISOString(),
    });
    expect(parsed.success).toBe(false);
  });
});

describe("actions", () => {
  it("replies through the provider; the reply joins the thread", async () => {
    const result = await inbox.replyToMessage(A, {
      messageId: ids.comment!,
      text: "Thanks for writing!",
    });
    const reply = await getDb().message.findUniqueOrThrow({
      where: { id: result.replyId },
    });
    expect(reply.parentMessageId).toBe(ids.comment);
    expect(reply.sentById).toBe(A.userId);
    expect(reply.text).toBe("Thanks for writing!");
    expect(await actionsOf(ids.comment!)).toEqual([
      { type: "REPLY", actorId: A.userId },
    ]);
    expect((await auditsOf(A, "message.replied"))[0]?.entityId).toBe(
      ids.comment,
    );

    const detail = await view.getInboxMessage(A, ids.comment!);
    expect(detail!.replies.map((r) => r.id)).toContain(result.replyId);
    expect(detail!.activity.first.map((f) => f.key)).toEqual(["first_reply"]);
  });

  it("can't reply where the doc has no reply type", async () => {
    await refused(
      inbox.replyToMessage(A, { messageId: ids.post!, text: "Hi" }),
      /can't be replied to/,
    );
  });

  it("likes only where the provider supports it, and only once", async () => {
    await refused(
      inbox.likeMessage(A, { messageId: ids.comment! }),
      /doesn't support likes/,
    );
    expect((await view.getInboxMessage(A, ids.comment!))!.can.like).toBe(false);
    expect((await view.getInboxMessage(A, ids.pm!))!.can.like).toBe(true);
    await inbox.likeMessage(A, { messageId: ids.pm! });
    expect(await actionsOf(ids.pm!)).toEqual([
      { type: "LIKE", actorId: A.userId },
    ]);
    await refused(inbox.likeMessage(A, { messageId: ids.pm! }), /already/);
    expect(await auditsOf(A, "message.liked")).toHaveLength(1);
  });

  it("tags within the tag's groups; tagging again adds nothing", async () => {
    const db = getDb();
    const onlyA2 = await db.tag.create({
      data: {
        workspaceId: A.workspaceId,
        text: `FB only ${run}`,
        type: "LABEL",
        anyGroup: false,
      },
    });
    await db.tagGroup.create({
      data: { workspaceId: A.workspaceId, tagId: onlyA2.id, groupId: groupA2 },
    });
    const any = await db.tag.create({
      data: {
        workspaceId: A.workspaceId,
        text: `Any ${run}`,
        type: "LABEL",
        anyGroup: true,
      },
    });
    await refused(
      inbox.tagMessages(A, { messageIds: [ids.dm!], tagIds: [onlyA2.id] }),
      /can't be used/,
    );
    expect(
      await inbox.tagMessages(A, {
        messageIds: [ids.dm!, ids.pm!],
        tagIds: [any.id],
      }),
    ).toEqual({ tagged: 2 });
    expect(
      await inbox.tagMessages(A, { messageIds: [ids.dm!], tagIds: [any.id] }),
    ).toEqual({ tagged: 0 });
    expect(
      (await actionsOf(ids.dm!)).filter((a) => a.type === "TAG"),
    ).toHaveLength(1);
    expect(
      (
        await view.listInbox(A.workspaceId, filters({ tagIds: any.id }))
      ).data.map((m) => m.id),
    ).toEqual([ids.pm, ids.dm]);

    await inbox.untagMessage(A, { messageId: ids.pm!, tagId: any.id });
    expect(await auditsOf(A, "message.untagged")).toHaveLength(1);
    // Removing a tag isn't one of the doc's actions.
    expect(
      (await actionsOf(ids.pm!)).filter((a) => a.type === "TAG"),
    ).toHaveLength(1);
  });

  it("completes once; “has action since” counts it", async () => {
    const before = new Date(Date.now() - 1000);
    expect(
      await inbox.completeMessages(A, { messageIds: [ids.tie1!, ids.tie2!] }),
    ).toEqual({ completed: 2 });
    expect(
      await inbox.completeMessages(A, { messageIds: [ids.tie1!] }),
    ).toEqual({ completed: 0 });
    const since = (
      await view.listInbox(
        A.workspaceId,
        filters({ actionSince: before.toISOString() }),
      )
    ).data.map((m) => m.id);
    expect(since).toEqual(expect.arrayContaining([ids.tie1, ids.tie2]));
    expect(since).not.toContain(ids.tie3);
  });
});

describe("cases", () => {
  let caseId: string;

  it("creates a case from messages; the first is the anchor", async () => {
    const before = new Date(Date.now() - 1000);
    ({ caseId } = await inbox.createCaseFromMessages(A, {
      messageIds: [ids.tie3!, ids.post!],
      type: "SUPPORT",
      priority: "HIGH",
      groupId: groupA,
      queueId: null,
    }));
    const links = await getDb().caseMessage.findMany({
      where: { caseId },
      select: { messageId: true, isAnchor: true, direction: true },
    });
    expect(links.find((l) => l.isAnchor)?.messageId).toBe(ids.tie3);
    expect(await actionsOf(ids.tie3!)).toEqual([
      { type: "CASE", actorId: A.userId },
    ]);
    expect(await auditsOf(A, "case.created")).toHaveLength(1);
    expect(await auditsOf(A, "message.added_to_case")).toHaveLength(2);
    // The app's CASE action isn't a doc action: no "has action since" match.
    const since = (
      await view.listInbox(
        A.workspaceId,
        filters({ actionSince: before.toISOString() }),
      )
    ).data.map((m) => m.id);
    expect(since).not.toContain(ids.tie3);
    const detail = await view.getInboxMessage(A, ids.tie3!);
    expect(detail!.case).toMatchObject({ id: caseId, messageCount: 2 });
    expect(detail!.activity.first).toEqual([]);
    expect(detail!.can.case).toBe(false);
  });

  it("refuses a message already in a case", async () => {
    await refused(
      inbox.createCaseFromMessages(A, {
        messageIds: [ids.tie3!],
        type: null,
        priority: "UNDEFINED",
        groupId: null,
        queueId: null,
      }),
      /already in a case/,
    );
  });

  it("adds to an open case, not a closed one", async () => {
    expect(
      await inbox.addMessagesToExistingCase(A, {
        messageIds: [ids.dm!],
        caseId,
      }),
    ).toEqual({ caseId, added: 1 });
    await getDb().case.update({
      where: { id: caseId },
      data: { status: "CLOSED" },
    });
    await refused(
      inbox.addMessagesToExistingCase(A, { messageIds: [ids.pm!], caseId }),
      /closed/,
    );
    expect(await view.listInboxCaseOptions(A.workspaceId)).toEqual([]);
  });
});

describe("the detail pane", () => {
  it("shows the thread both ways and DM media without a URL", async () => {
    const comment = await view.getInboxMessage(A, ids.comment!);
    expect(comment!.ancestors.map((m) => m.id)).toEqual([ids.post]);
    const post = await view.getInboxMessage(A, ids.post!);
    expect(post!.replies.map((m) => m.id)).toContain(ids.comment);
    expect(post!.visualMedia).toEqual([
      { mediaUrl: "/api/demo-media/photo-x1.svg", mediaType: "PHOTO" },
    ]);
    const dm = await view.getInboxMessage(A, ids.dm!);
    expect(dm!.visualMedia).toEqual([{ mediaUrl: null, mediaType: "PHOTO" }]);
  });

  it("viewers see everything but may do nothing", async () => {
    const detail = await view.getInboxMessage(
      { ...A, role: "VIEWER" },
      ids.comment!,
    );
    expect(detail!.can).toEqual({
      reply: false,
      like: false,
      tag: false,
      complete: false,
      case: false,
    });
  });
});

describe("workspace isolation", () => {
  it("never lists or opens another workspace's messages", async () => {
    const bIds = await listAll(B);
    expect(bIds).toEqual([ids["b-only"]]);
    expect(await view.getInboxMessage(B, ids.comment!)).toBeNull();
    expect(await view.getInboxMessage(A, ids["b-only"]!)).toBeNull();
    // A's group can't be used to filter B's inbox.
    expect(
      (await view.listInbox(B.workspaceId, filters({ groupId: groupA }))).data,
    ).toEqual([]);
  });

  it("refuses every action on another workspace's messages, tags and cases", async () => {
    await refused(
      inbox.replyToMessage(B, { messageId: ids.comment!, text: "x" }),
    );
    await refused(inbox.likeMessage(B, { messageId: ids.pm! }));
    await refused(inbox.completeMessages(B, { messageIds: [ids.tie3!] }));
    const bTag = await getDb().tag.create({
      data: { workspaceId: B.workspaceId, text: `B ${run}`, type: "LABEL" },
    });
    await refused(
      inbox.tagMessages(A, { messageIds: [ids.comment!], tagIds: [bTag.id] }),
    );
    await refused(
      inbox.tagMessages(B, { messageIds: [ids.comment!], tagIds: [bTag.id] }),
    );
    const bCase = await inbox.createCaseFromMessages(B, {
      messageIds: [ids["b-only"]!],
      type: null,
      priority: "UNDEFINED",
      groupId: null,
      queueId: null,
    });
    await refused(
      inbox.addMessagesToExistingCase(A, {
        messageIds: [ids.tie1!],
        caseId: bCase.caseId,
      }),
      /no longer exists/,
    );
    await refused(
      inbox.createCaseFromMessages(B, {
        messageIds: [ids.tie1!],
        type: null,
        priority: "UNDEFINED",
        groupId: null,
        queueId: null,
      }),
    );
    expect(await actionsOf(ids["b-only"]!)).toEqual([
      { type: "CASE", actorId: B.userId },
    ]);
  });
});

describe("live updates (Supabase Realtime)", () => {
  it("broadcasts new messages to the workspace's private topic, ids only", async () => {
    // Plain pg client, to see realtime.send()'s warnings. Rolled back.
    const client = new pg.Client({ connectionString: process.env.DIRECT_URL });
    const notices: string[] = [];
    client.on("notice", (n) => notices.push(n.message ?? ""));
    await client.connect();
    try {
      await client.query("begin");
      const id = randomUUID();
      await client.query(
        `insert into messages ("id", "workspaceId", "profileId", "guid", "network", "postType", "createdTime", "hashtags", "updatedAt")
         values ($1, $2, $3, $4, 'INSTAGRAM', 'INSTAGRAM_GRAPH_COMMENT', now(), '{}', now())`,
        [id, A.workspaceId, ig, `${run}_live`],
      );
      const { rows } = await client.query<{
        private: boolean;
        payload: Record<string, unknown>;
      }>(
        `select private, payload from realtime.messages
          where topic = $1 and event = 'INSERT'`,
        [`inbox:${A.workspaceId}`],
      );
      const hit = rows.find((r) =>
        (r.payload.messageIds as string[]).includes(id),
      );
      if (hit) {
        expect(hit.private).toBe(true);
        expect(hit.payload.count).toBe(1);
        expect(Object.keys(hit.payload).sort()).toEqual(
          ["count", "id", "messageIds", "parentIds"].sort(),
        );
      } else {
        // Supabase creates the day's realtime.messages partition when a
        // Realtime client connects; until then realtime.send() only warns
        // (and the message is still stored). The trigger did try to send.
        expect(notices.join(" ")).toMatch(
          /WarnSendingBroadcastMessage: no partition/,
        );
      }
      const stored = await client.query(
        `select 1 from messages where id = $1`,
        [id],
      );
      expect(stored.rowCount).toBe(1);
    } finally {
      await client.query("rollback").catch(() => undefined);
      await client.end();
    }
  });

  it("lets only members of the workspace receive it", async () => {
    const canReceive = (userId: string | null, topic: string) =>
      getDb().$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`set local role authenticated`);
        await tx.$executeRawUnsafe(
          `select set_config('request.jwt.claims', $1, true)`,
          JSON.stringify({
            sub: userId ? authIds.get(userId) : randomUUID(),
            role: "authenticated",
          }),
        );
        const [row] = await tx.$queryRawUnsafe<{ ok: boolean }[]>(
          `select app_private.can_receive_inbox_topic($1) as ok`,
          topic,
        );
        return row!.ok;
      });
    expect(await canReceive(A.userId, `inbox:${A.workspaceId}`)).toBe(true);
    expect(await canReceive(B.userId, `inbox:${A.workspaceId}`)).toBe(false);
    expect(await canReceive(null, `inbox:${A.workspaceId}`)).toBe(false);
    expect(await canReceive(A.userId, `other:${A.workspaceId}`)).toBe(false);
    expect(await canReceive(A.userId, `inbox:not-a-uuid`)).toBe(false);

    const [policy] = await getDb().$queryRawUnsafe<{ roles: string[] }[]>(
      `select roles::text[] as roles from pg_policies
        where schemaname = 'realtime' and tablename = 'messages'
          and policyname = 'workspace members receive inbox broadcasts'`,
    );
    expect(policy?.roles).toEqual(["authenticated"]);
  });
});
