/**
 * Cases against the LIVE database (npm run test:db): the doc's time-field
 * rules on real rows (updated_time for metadata only; latest_activity_time
 * also for comments and messages; last_closed_time), case history,
 * round-robin assignment, message direction (SENT replies, RECEIVED synced
 * replies), the doc-style filters and cursor paging, and that nothing
 * reaches another workspace. Everything created here is deleted afterwards.
 */
import { randomUUID } from "node:crypto";

import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

config({ path: [".env.local", ".env"], quiet: true });
vi.setConfig({ testTimeout: 60_000 });

const { getDb } = await import("@/server/db");
const { UserError } = await import("@/server/user-error");
const { upsertUserFromAuth } = await import("@/server/repositories/users");
const { createMembership } = await import("@/server/repositories/memberships");
const { createProfile } = await import("@/server/repositories/social-profiles");
const { storeProviderMessages } =
  await import("@/server/repositories/messages");
const { createWorkspaceForUser } = await import("@/server/services/onboarding");
const inbox = await import("@/server/services/inbox/actions");
const core = await import("@/server/services/cases/core");
const manage = await import("@/server/services/cases/manage");
const view = await import("@/server/services/cases/view");
const { caseFiltersSchema } = await import("@/lib/cases/filters");

type Actor = import("@/server/services/actor").Actor;
type ProviderMessage = import("@/providers/types").ProviderMessage;

const run = randomUUID().slice(0, 8);
const T0 = new Date("2026-12-01T09:00:00.000Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const created = { users: [] as string[], workspaces: [] as string[] };

let A: Actor;
let B: Actor;
let member1: string;
let member2: string;
let viewer: string;
let queue: string;
let manualQueue: string;
let profile: string;
let bProfile: string;
let tagA: string;
let tagB: string;
const msg: Record<string, string> = {};

async function makeUser(label: string) {
  const { user } = await upsertUserFromAuth({
    authUserId: randomUUID(),
    email: `cases-${label}-${run}@test.invalid`,
    name: `Cases ${label}`,
  });
  created.users.push(user.id);
  return user;
}

async function makeActor(label: string): Promise<Actor> {
  const user = await makeUser(label);
  const workspace = await createWorkspaceForUser(user, {
    name: `Cases ${label}`,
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
    fromGuid: "customer_1",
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

const timesOf = (caseId: string) =>
  getDb().case.findUniqueOrThrow({
    where: { id: caseId },
    select: {
      createdTime: true,
      updatedTime: true,
      latestActivityTime: true,
      lastClosedTime: true,
      assignedById: true,
      assignedByRule: true,
      status: true,
    },
  });
const eventsOf = (caseId: string) =>
  getDb().caseEvent.findMany({
    where: { caseId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { type: true, actorId: true, byRule: true, data: true },
  });

async function refused(promise: Promise<unknown>, pattern?: RegExp) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(UserError);
  if (pattern) expect((error as Error).message).toMatch(pattern);
}

const filters = (input: Record<string, unknown> = {}) =>
  caseFiltersSchema.parse(input);

async function listAll(actor: Actor, input: Record<string, unknown> = {}) {
  const out: string[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 50; i++) {
    const page = await view.listCasesPage(
      actor.workspaceId,
      filters({ ...input, ...(cursor ? { cursor } : {}) }),
    );
    out.push(...page.data.map((c) => c.id));
    if (!page.paging) return out;
    cursor = page.paging.nextCursor;
  }
  throw new Error("Too many pages.");
}

beforeAll(async () => {
  A = await makeActor("a");
  B = await makeActor("b");
  const db = getDb();
  member1 = (await makeUser("m1")).id;
  member2 = (await makeUser("m2")).id;
  viewer = (await makeUser("viewer")).id;
  for (const [userId, role] of [
    [member1, "MEMBER"],
    [member2, "MEMBER"],
    [viewer, "VIEWER"],
  ] as const) {
    await createMembership({ workspaceId: A.workspaceId, userId, role });
  }
  const team = await db.team.create({
    data: { workspaceId: A.workspaceId, name: `Support ${run}` },
  });
  await db.teamMember.createMany({
    data: [member1, member2, viewer].map((userId) => ({
      workspaceId: A.workspaceId,
      teamId: team.id,
      userId,
    })),
  });
  queue = (
    await db.queue.create({
      data: {
        workspaceId: A.workspaceId,
        name: `Round-robin ${run}`,
        autoAssign: true,
        teams: { create: { teamId: team.id } },
      },
    })
  ).id;
  manualQueue = (
    await db.queue.create({
      data: {
        workspaceId: A.workspaceId,
        name: `Manual ${run}`,
        teams: { create: { teamId: team.id } },
      },
    })
  ).id;
  tagA = (
    await db.tag.create({
      data: {
        workspaceId: A.workspaceId,
        text: `VIP ${run}`,
        type: "LABEL",
        anyGroup: true,
      },
    })
  ).id;
  tagB = (
    await db.tag.create({
      data: {
        workspaceId: B.workspaceId,
        text: `B ${run}`,
        type: "LABEL",
        anyGroup: true,
      },
    })
  ).id;
  const newProfile = (workspaceId: string) =>
    createProfile(workspaceId, {
      networkType: "INSTAGRAM",
      name: `IG ${run}`,
      nativeName: "brand",
      nativeId: randomUUID(),
      providerKey: "demo",
      groupIds: [],
    });
  profile = (await newProfile(A.workspaceId)).id;
  bProfile = (await newProfile(B.workspaceId)).id;
  const stored = await storeProviderMessages(
    A.workspaceId,
    { id: profile, networkType: "INSTAGRAM" },
    ["dm1", "dm2", "dm3", "dm4", "dm5"].map((g, i) =>
      message(g, {
        postType: "INSTAGRAM_DIRECT_MESSAGE",
        createdTime: at(-60 + i),
      }),
    ),
  );
  for (const s of stored) msg[s.message.guid.slice(run.length + 1)] = s.id;
  const bStored = await storeProviderMessages(
    B.workspaceId,
    { id: bProfile, networkType: "INSTAGRAM" },
    [message("bdm", { postType: "INSTAGRAM_DIRECT_MESSAGE" })],
  );
  msg.bdm = bStored[0]!.id;
});

afterAll(async () => {
  const db = getDb();
  await db.auditLog.deleteMany({ where: { actorId: { in: created.users } } });
  await db.workspace.deleteMany({ where: { id: { in: created.workspaces } } });
  await db.user.deleteMany({ where: { id: { in: created.users } } });
  await db.$disconnect();
});

describe("cases", () => {
  let caseId: string;

  it("creates a case in a round-robin queue: anchor, history, first member's turn", async () => {
    const result = await inbox.createCaseFromMessages(
      A,
      {
        messageIds: [msg.dm1!, msg.dm2!],
        type: "SUPPORT",
        priority: "HIGH",
        groupId: null,
        queueId: queue,
      },
      T0,
    );
    caseId = result.caseId;
    const [first, second] = [member1, member2].sort();
    // Viewers can't work cases, so they never get a turn.
    expect(result.assignee).toBe(first);
    expect(await timesOf(caseId)).toMatchObject({
      createdTime: T0,
      updatedTime: T0,
      latestActivityTime: T0,
      lastClosedTime: null,
      assignedById: null,
      assignedByRule: true,
    });
    const links = await getDb().caseMessage.findMany({
      where: { caseId },
      select: { messageId: true, isAnchor: true, direction: true },
    });
    expect(links).toEqual(
      expect.arrayContaining([
        { messageId: msg.dm1, isAnchor: true, direction: "RECEIVED" },
        { messageId: msg.dm2, isAnchor: false, direction: "RECEIVED" },
      ]),
    );
    expect((await eventsOf(caseId)).map((e) => [e.type, e.byRule])).toEqual([
      ["CREATED", false],
      ["ASSIGNED", true],
    ]);

    // The next case in the queue goes to the next member, then wraps.
    const next = await inbox.createCaseFromMessages(A, {
      messageIds: [msg.dm3!],
      type: null,
      priority: "UNDEFINED",
      groupId: null,
      queueId: queue,
    });
    expect(next.assignee).toBe(second);
    const wrap = await inbox.createCaseFromMessages(A, {
      messageIds: [msg.dm4!],
      type: "LEAD",
      priority: "LOW",
      groupId: null,
      queueId: queue,
    });
    expect(wrap.assignee).toBe(first);
  });

  it("a queue without round-robin leaves the case unassigned", async () => {
    const result = await inbox.createCaseFromMessages(A, {
      messageIds: [msg.dm5!],
      type: "QUESTION",
      priority: "MEDIUM",
      groupId: null,
      queueId: manualQueue,
    });
    expect(result.assignee).toBeNull();
    expect(
      await getDb().caseAssignee.count({ where: { caseId: result.caseId } }),
    ).toBe(0);
  });

  it("an internal comment moves latest_activity_time, not updated_time", async () => {
    await manage.commentOnCase(A, { caseId, body: "Called them." }, at(1));
    expect(await timesOf(caseId)).toMatchObject({
      updatedTime: T0,
      latestActivityTime: at(1),
    });
  });

  it("a status change moves both and is in the history", async () => {
    await manage.updateCaseFields(A, { caseId, status: "ON_HOLD" }, at(2));
    expect(await timesOf(caseId)).toMatchObject({
      status: "ON_HOLD",
      updatedTime: at(2),
      latestActivityTime: at(2),
    });
    const last = (await eventsOf(caseId)).at(-1)!;
    expect(last).toMatchObject({
      type: "STATUS_CHANGED",
      actorId: A.userId,
      data: { from: "OPEN", to: "ON_HOLD" },
    });
  });

  it("setting a field to the value it has changes nothing", async () => {
    const result = await manage.updateCaseFields(
      A,
      { caseId, status: "ON_HOLD", priority: "HIGH" },
      at(3),
    );
    expect(result.changed).toBe(false);
    expect((await timesOf(caseId)).updatedTime).toEqual(at(2));
  });

  it("closing sets last_closed_time; reopening keeps it", async () => {
    await manage.updateCaseFields(A, { caseId, status: "CLOSED" }, at(4));
    expect(await timesOf(caseId)).toMatchObject({
      lastClosedTime: at(4),
      updatedTime: at(4),
    });
    await manage.updateCaseFields(A, { caseId, status: "OPEN" }, at(5));
    expect(await timesOf(caseId)).toMatchObject({
      status: "OPEN",
      lastClosedTime: at(4),
      updatedTime: at(5),
    });
  });

  it("assigning makes the user assigned_by and moves updated_time", async () => {
    await manage.assignCase(A, { caseId, userIds: [member2, member1] }, at(6));
    const times = await timesOf(caseId);
    expect(times).toMatchObject({
      assignedById: A.userId,
      assignedByRule: false,
      updatedTime: at(6),
    });
    const last = (await eventsOf(caseId)).at(-1)!;
    expect(last.type).toBe("ASSIGNED");
    expect(last.data).toMatchObject({ to: [member1, member2].sort() });
    // The same people again: no change.
    expect(
      (
        await manage.assignCase(
          A,
          { caseId, userIds: [member1, member2] },
          at(7),
        )
      ).changed,
    ).toBe(false);
  });

  it("viewers and non-members can't be assigned", async () => {
    await refused(
      manage.assignCase(A, { caseId, userIds: [viewer] }),
      /Viewers/,
    );
    await refused(
      manage.assignCase(A, { caseId, userIds: [B.userId] }),
      /no longer in the workspace/,
    );
  });

  it("tags record who added them and when, in the history too", async () => {
    await manage.tagCase(A, { caseId, tagId: tagA }, at(8));
    const tag = await getDb().caseTag.findFirstOrThrow({
      where: { caseId, tagId: tagA },
    });
    expect(tag).toMatchObject({ updatedById: A.userId, updatedTime: at(8) });
    expect((await timesOf(caseId)).updatedTime).toEqual(at(8));
    // Adding it again changes nothing.
    expect(
      (await manage.tagCase(A, { caseId, tagId: tagA }, at(9))).changed,
    ).toBe(false);
    await manage.untagCase(A, { caseId, tagId: tagA }, at(10));
    expect((await timesOf(caseId)).updatedTime).toEqual(at(10));
    const types = (await eventsOf(caseId)).map((e) => e.type);
    expect(types.slice(-2)).toEqual(["TAG_ADDED", "TAG_REMOVED"]);
    await manage.tagCase(A, { caseId, tagId: tagA }, at(11));
  });

  it("adding a message from the inbox moves latest_activity_time only", async () => {
    const stored = await storeProviderMessages(
      A.workspaceId,
      { id: profile, networkType: "INSTAGRAM" },
      [message("dm6", { postType: "INSTAGRAM_DIRECT_MESSAGE" })],
    );
    msg.dm6 = stored[0]!.id;
    await inbox.addMessagesToExistingCase(
      A,
      { caseId, messageIds: [msg.dm6] },
      at(12),
    );
    expect(await timesOf(caseId)).toMatchObject({
      updatedTime: at(11),
      latestActivityTime: at(12),
    });
  });

  it("a synced reply to a case message joins it as RECEIVED (the profile's own as SENT)", async () => {
    const stored = await storeProviderMessages(
      A.workspaceId,
      { id: profile, networkType: "INSTAGRAM" },
      [
        message("in1", {
          postType: "INSTAGRAM_DIRECT_MESSAGE",
          parentGuid: `${run}_dm1`,
          createdTime: at(13),
        }),
        // A reply to that reply, in the same batch.
        message("out1", {
          postType: "INSTAGRAM_DIRECT_MESSAGE",
          parentGuid: `${run}_in1`,
          createdTime: at(14),
          sentByProfile: true,
        }),
      ],
    );
    const linked = await getDb().$transaction((tx) =>
      core.linkSyncedReplies(
        tx,
        A.workspaceId,
        stored.map((s) => ({
          id: s.id,
          parentMessageId: s.parentMessageId,
          createdTime: s.message.createdTime,
          sentByProfile: s.message.sentByProfile,
        })),
        at(20),
      ),
    );
    expect(linked).toBe(2);
    const directions = await getDb().caseMessage.findMany({
      where: { caseId, messageId: { in: stored.map((s) => s.id) } },
      select: { messageId: true, direction: true },
    });
    expect(new Map(directions.map((d) => [d.messageId, d.direction]))).toEqual(
      new Map([
        [stored[0]!.id, "RECEIVED"],
        [stored[1]!.id, "SENT"],
      ]),
    );
    // latest_activity_time = the newest message's time, updated_time unchanged.
    expect(await timesOf(caseId)).toMatchObject({
      updatedTime: at(11),
      latestActivityTime: at(14),
    });
  });

  it("a reply sent from the app to a case message joins the case as SENT", async () => {
    const { replyId, caseId: replyCase } = await inbox.replyToMessage(
      A,
      { messageId: msg.dm1!, text: "On it." },
      at(30),
    );
    expect(replyCase).toBe(caseId);
    const link = await getDb().caseMessage.findFirstOrThrow({
      where: { messageId: replyId },
    });
    expect(link).toMatchObject({ caseId, direction: "SENT", isAnchor: false });
    expect(await timesOf(caseId)).toMatchObject({
      updatedTime: at(11),
      latestActivityTime: at(30),
    });
  });

  it("the detail page shows messages, comments and history in time order", async () => {
    const result = await view.getCaseDetail(A, caseId);
    const timeline = result!.detail.timeline;
    expect(timeline.map((e) => e.at)).toEqual(
      [...timeline.map((e) => e.at)].sort(),
    );
    expect(timeline.filter((e) => e.kind === "comment")).toHaveLength(1);
    expect(
      timeline.filter((e) => e.kind === "message").map((e) => e.id),
    ).toContain(msg.dm6);
    expect(result!.detail.tags[0]).toMatchObject({
      id: tagA,
      updatedBy: { id: A.userId },
    });
    expect(result!.detail.assignedBy).toMatchObject({ id: A.userId });
    // Tag options leave out tags already on the case.
    expect(result!.options.tags.map((t) => t.id)).not.toContain(tagA);
  });

  it("filters like the doc's Cases endpoint", async () => {
    const ids = async (input: Record<string, unknown>) =>
      (await listAll(A, input)).sort();
    const all = await ids({});
    expect(all).toHaveLength(4);
    expect(await ids({ queueIds: manualQueue })).toHaveLength(1);
    expect(await ids({ types: "SUPPORT,LEAD" })).toHaveLength(2);
    expect(await ids({ priorities: "HIGH" })).toEqual([caseId]);
    expect(await ids({ statuses: "OPEN" })).toHaveLength(4);
    expect(await ids({ tagIds: tagA })).toEqual([caseId]);
    expect(await ids({ excludeTagIds: tagA })).toHaveLength(3);
    expect(await ids({ assignedTo: member2 })).toHaveLength(2);
    expect(await ids({ assignedBy: "rule" })).toHaveLength(2);
    expect(await ids({ assignedBy: A.userId })).toEqual([caseId]);
    expect(await ids({ createdBy: A.userId })).toHaveLength(4);
    expect(await ids({ createdBy: member1 })).toHaveLength(0);
    // updated_time: only this case was changed after creation.
    expect(
      await ids({
        updatedFrom: at(1).toISOString(),
        updatedBefore: at(60).toISOString(),
      }),
    ).toEqual([caseId]);
    // latest_activity_time: comments and messages count.
    expect(
      await ids({
        activityFrom: at(29).toISOString(),
        activityBefore: at(31).toISOString(),
      }),
    ).toEqual([caseId]);
    expect(
      await ids({
        createdFrom: T0.toISOString(),
        createdBefore: at(1).toISOString(),
      }),
    ).toEqual([caseId]);
  });

  it("pages one at a time, in both sorts, without repeats", async () => {
    for (const sort of ["created_time:asc", "updated_time:desc"]) {
      const paged = await listAll(A, { limit: 1, sort });
      expect(new Set(paged).size).toBe(4);
    }
    // Sorted by updated_time (then id), newest first.
    const updatedFirst = await listAll(A, { sort: "updated_time:desc" });
    const rows = await getDb().case.findMany({
      where: { workspaceId: A.workspaceId },
      orderBy: [{ updatedTime: "desc" }, { id: "desc" }],
      select: { id: true },
    });
    expect(updatedFirst).toEqual(rows.map((r) => r.id));
    await refused(
      view.listCasesPage(A.workspaceId, filters({ cursor: "nope" })),
      /cursor/,
    );
  });

  it("another workspace can't see or change the case", async () => {
    expect(await listAll(B)).toEqual([]);
    expect(await view.getCaseDetail(B, caseId)).toBeNull();
    await refused(
      manage.updateCaseFields(B, { caseId, status: "CLOSED" }),
      /no longer exists/,
    );
    await refused(
      manage.commentOnCase(B, { caseId, body: "x" }),
      /no longer exists/,
    );
    await refused(
      manage.assignCase(B, { caseId, userIds: [] }),
      /no longer exists/,
    );
    await refused(
      manage.tagCase(B, { caseId, tagId: tagB }),
      /no longer exists/,
    );
    // A's own case can't take B's tag, queue or messages.
    await refused(
      manage.tagCase(A, { caseId, tagId: tagB }),
      /isn't available/,
    );
    await refused(
      manage.updateCaseFields(A, {
        caseId,
        queueId: randomUUID(),
      }),
      /queue no longer exists/,
    );
    await refused(
      inbox.addMessagesToExistingCase(A, { caseId, messageIds: [msg.bdm!] }),
      /no longer exist/,
    );
    await refused(
      inbox.addMessagesToExistingCase(B, {
        caseId,
        messageIds: [msg.bdm!],
      }),
      /no longer exists/,
    );
    expect(
      await getDb().case.findUniqueOrThrow({ where: { id: caseId } }),
    ).toMatchObject({ status: "OPEN" });
  });
});
