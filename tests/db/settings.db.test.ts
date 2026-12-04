/**
 * Workspace administration services against the LIVE database
 * (npm run test:db): role rules, invitations, groups, tags, teams, queues,
 * audit entries, and that nothing can reach into another workspace.
 * Everything created here is deleted afterwards.
 */
import { randomUUID } from "node:crypto";

import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

config({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/server/db");
const { UserError } = await import("@/server/user-error");
const { listAuditLogs } = await import("@/server/repositories/audit-logs");
const { listGroups } = await import("@/server/repositories/groups");
const { findMembership, listMembers } =
  await import("@/server/repositories/memberships");
const { listQueues } = await import("@/server/repositories/queues");
const { listTags } = await import("@/server/repositories/tags");
const { listTeams } = await import("@/server/repositories/teams");
const { upsertUserFromAuth } = await import("@/server/repositories/users");
const { createWorkspaceForUser } = await import("@/server/services/onboarding");
const { updateGeneralSettings } =
  await import("@/server/services/settings/general");
const groups = await import("@/server/services/settings/groups");
const invitations = await import("@/server/services/settings/invitations");
const members = await import("@/server/services/settings/members");
const queues = await import("@/server/services/settings/queues");
const tags = await import("@/server/services/settings/tags");
const teams = await import("@/server/services/settings/teams");

type User = Awaited<ReturnType<typeof upsertUserFromAuth>>["user"];
type Actor = import("@/server/services/actor").Actor;

const run = randomUUID().slice(0, 8);
const created: { users: string[]; workspaces: string[] } = {
  users: [],
  workspaces: [],
};

async function makeUser(label: string): Promise<User> {
  const { user } = await upsertUserFromAuth({
    authUserId: randomUUID(),
    email: `settings-${label}-${run}@test.invalid`,
    name: `Settings ${label}`,
  });
  created.users.push(user.id);
  return user;
}

let owner: User;
let admin: User;
let viewer: User;
let outsider: User;
let ws: string;
let otherWs: string;
let asOwner: Actor;
let asAdmin: Actor;
let asOutsider: Actor;

/** Expects a UserError (optionally with a message match). */
async function refused(promise: Promise<unknown>, message?: RegExp) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(UserError);
  if (message) expect((error as Error).message).toMatch(message);
}

/** Invites `user` and accepts as them; returns the role they got. */
async function join(user: User, role: "ADMIN" | "MEMBER" | "VIEWER") {
  const issued = await invitations.inviteMember(
    asOwner,
    { email: user.email, role },
    { origin: "http://test", workspaceName: "WS" },
  );
  const token = issued.url.split("/invite/")[1];
  await invitations.acceptInvitation(user, decodeURIComponent(token));
}

beforeAll(async () => {
  owner = await makeUser("owner");
  admin = await makeUser("admin");
  viewer = await makeUser("viewer");
  outsider = await makeUser("outsider");
  ws = (
    await createWorkspaceForUser(owner, { name: "Settings A", timezone: "UTC" })
  ).id;
  otherWs = (
    await createWorkspaceForUser(outsider, {
      name: "Settings B",
      timezone: "UTC",
    })
  ).id;
  created.workspaces.push(ws, otherWs);
  asOwner = { workspaceId: ws, userId: owner.id, role: "OWNER" };
  asAdmin = { workspaceId: ws, userId: admin.id, role: "ADMIN" };
  asOutsider = { workspaceId: otherWs, userId: outsider.id, role: "OWNER" };
  await join(admin, "ADMIN");
  await join(viewer, "VIEWER");
});

afterAll(async () => {
  const db = getDb();
  await db.auditLog.deleteMany({ where: { actorId: { in: created.users } } });
  await db.workspace.deleteMany({ where: { id: { in: created.workspaces } } });
  await db.user.deleteMany({ where: { id: { in: created.users } } });
  await db.$disconnect();
});

describe("invitations", () => {
  it("accepted invitations created memberships with the invited role", async () => {
    expect((await findMembership(ws, admin.id))?.role).toBe("ADMIN");
    expect((await findMembership(ws, viewer.id))?.role).toBe("VIEWER");
  });

  it("stores only a hash of the token", async () => {
    const issued = await invitations.inviteMember(
      asOwner,
      { email: `hash-${run}@test.invalid`, role: "MEMBER" },
      { origin: "http://test", workspaceName: "WS" },
    );
    const token = decodeURIComponent(issued.url.split("/invite/")[1]);
    const row = await getDb().invitation.findUniqueOrThrow({
      where: { id: issued.id },
    });
    expect(row.tokenHash).not.toBe(token);
    expect(row.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(issued.emailSent).toBe(false); // sendEmail() is a stub for now
    expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBeGreaterThan(
      6.9 * 24 * 3600 * 1000,
    );
  });

  it("can be used once, only by the invited email", async () => {
    const guest = await makeUser("guest");
    const issued = await invitations.inviteMember(
      asOwner,
      { email: guest.email, role: "MEMBER" },
      { origin: "http://test", workspaceName: "WS" },
    );
    const token = decodeURIComponent(issued.url.split("/invite/")[1]);

    await refused(invitations.acceptInvitation(outsider, token), /is for/);
    await invitations.acceptInvitation(guest, token);
    expect((await findMembership(ws, guest.id))?.role).toBe("MEMBER");
    await refused(
      invitations.acceptInvitation(guest, token),
      /no longer valid/,
    );
  });

  it("expired, revoked and replaced links don't work", async () => {
    const email = `late-${run}@test.invalid`;
    const context = { origin: "http://test", workspaceName: "WS" };
    const past = new Date(Date.now() - 8 * 24 * 3600 * 1000);
    const old = await invitations.inviteMember(
      asOwner,
      { email, role: "MEMBER" },
      context,
      past,
    );
    const oldToken = decodeURIComponent(old.url.split("/invite/")[1]);
    expect((await invitations.previewInvitation(oldToken)).status).toBe(
      "expired",
    );

    const renewed = await invitations.renewMemberInvitation(
      asOwner,
      { id: old.id },
      context,
    );
    const newToken = decodeURIComponent(renewed.url.split("/invite/")[1]);
    expect((await invitations.previewInvitation(oldToken)).status).toBe(
      "invalid",
    );
    expect((await invitations.previewInvitation(newToken)).status).toBe(
      "pending",
    );

    await invitations.revokeMemberInvitation(asOwner, { id: old.id });
    expect((await invitations.previewInvitation(newToken)).status).toBe(
      "revoked",
    );
  });

  it("refuses to invite an existing member, and admins can't invite owners", async () => {
    const context = { origin: "http://test", workspaceName: "WS" };
    await refused(
      invitations.inviteMember(
        asOwner,
        { email: admin.email, role: "MEMBER" },
        context,
      ),
      /already a member/,
    );
    await refused(
      invitations.inviteMember(
        asAdmin,
        { email: `boss-${run}@test.invalid`, role: "OWNER" },
        context,
      ),
      /Only an owner/,
    );
  });

  it("can't be revoked from another workspace", async () => {
    const issued = await invitations.inviteMember(
      asOwner,
      { email: `cross-${run}@test.invalid`, role: "VIEWER" },
      { origin: "http://test", workspaceName: "WS" },
    );
    await refused(
      invitations.revokeMemberInvitation(asOutsider, { id: issued.id }),
    );
    const row = await getDb().invitation.findUniqueOrThrow({
      where: { id: issued.id },
    });
    expect(row.revokedAt).toBeNull();
  });
});

describe("member roles", () => {
  it("an admin can't promote to owner or touch an owner", async () => {
    await refused(
      members.changeMemberRole(asAdmin, { userId: viewer.id, role: "OWNER" }),
      /Only an owner can make/,
    );
    await refused(
      members.changeMemberRole(asAdmin, { userId: owner.id, role: "ADMIN" }),
      /Only an owner can change/,
    );
    await refused(
      members.removeMember(asAdmin, { userId: owner.id }),
      /Only an owner/,
    );
  });

  it("the last owner can't be demoted or removed", async () => {
    await refused(
      members.changeMemberRole(asOwner, { userId: owner.id, role: "ADMIN" }),
      /at least one owner/,
    );
    await refused(
      members.removeMember(asOwner, { userId: owner.id }),
      /at least one owner/,
    );
  });

  it("with a second owner, an owner can step down", async () => {
    await members.changeMemberRole(asOwner, {
      userId: admin.id,
      role: "OWNER",
    });
    await members.changeMemberRole(asOwner, {
      userId: owner.id,
      role: "ADMIN",
    });
    expect((await findMembership(ws, owner.id))?.role).toBe("ADMIN");
    // Restore for the remaining tests.
    await members.changeMemberRole(
      { ...asAdmin, role: "OWNER" },
      { userId: owner.id, role: "OWNER" },
    );
    await members.changeMemberRole(asOwner, {
      userId: admin.id,
      role: "ADMIN",
    });
  });

  it("can't change or remove someone in another workspace", async () => {
    await refused(
      members.changeMemberRole(asOutsider, {
        userId: viewer.id,
        role: "ADMIN",
      }),
      /no longer a member/,
    );
    await refused(members.removeMember(asOutsider, { userId: viewer.id }));
    expect((await findMembership(ws, viewer.id))?.role).toBe("VIEWER");
  });

  it("removing a member also removes them from teams", async () => {
    const temp = await makeUser("temp");
    await join(temp, "MEMBER");
    const team = await teams.createWorkspaceTeam(asOwner, {
      name: "Temp team",
      description: null,
      memberIds: [temp.id],
    });
    await members.removeMember(asAdmin, { userId: temp.id });
    const left = (await listTeams(ws)).find((t) => t.id === team.id);
    expect(left?.members).toEqual([]);
    expect((await listMembers(ws)).map((m) => m.userId)).not.toContain(temp.id);
  });
});

describe("groups, tags, teams and queues", () => {
  it("full lifecycle within one workspace", async () => {
    await updateGeneralSettings(asOwner, {
      name: "Settings A renamed",
      timezone: "Asia/Kolkata",
    });
    const group = await groups.createWorkspaceGroup(asOwner, { name: "Brand" });
    await groups.renameWorkspaceGroup(asOwner, {
      id: group.id,
      name: "Brand X",
    });

    const tag = await tags.createWorkspaceTag(asOwner, {
      text: "Spring",
      type: "CAMPAIGN",
      anyGroup: false,
      groupIds: [group.id],
    });
    await tags.setWorkspaceTagActive(asOwner, { id: tag.id, active: false });
    const listed = (await listTags(ws)).find((t) => t.id === tag.id);
    expect(listed?.active).toBe(false);
    expect(listed?.groups.map((g) => g.groupId)).toEqual([group.id]);
    await tags.setWorkspaceTagActive(asOwner, { id: tag.id, active: true });

    const team = await teams.createWorkspaceTeam(asOwner, {
      name: "Support",
      description: "Answers questions",
      memberIds: [owner.id, admin.id],
    });
    const queue = await queues.createWorkspaceQueue(asOwner, {
      name: "Pricing",
      description: null,
      teamIds: [team.id],
    });
    expect(
      (await listQueues(ws)).find((q) => q.id === queue.id)?.teams,
    ).toEqual([{ teamId: team.id }]);

    // In use: a case in the queue and the group blocks deleting both.
    const kase = await getDb().case.create({
      data: { workspaceId: ws, groupId: group.id, queueId: queue.id },
    });
    await refused(
      groups.deleteWorkspaceGroup(asOwner, { id: group.id }),
      /1 case/,
    );
    await refused(
      queues.deleteWorkspaceQueue(asOwner, { id: queue.id }),
      /1 case/,
    );
    await getDb().case.delete({ where: { id: kase.id } });

    await queues.deleteWorkspaceQueue(asOwner, { id: queue.id });
    await teams.deleteWorkspaceTeam(asOwner, { id: team.id });
    await tags.deleteWorkspaceTag(asOwner, { id: tag.id });
    await groups.deleteWorkspaceGroup(asOwner, { id: group.id });
    expect((await listGroups(ws)).map((g) => g.id)).not.toContain(group.id);

    const actions = (await listAuditLogs(ws, { take: 100 })).map(
      (l) => l.action,
    );
    for (const action of [
      "workspace.updated",
      "invitation.created",
      "invitation.accepted",
      "member.role_changed",
      "member.removed",
      "group.created",
      "group.renamed",
      "group.deleted",
      "tag.created",
      "tag.archived",
      "tag.restored",
      "tag.deleted",
      "team.created",
      "team.deleted",
      "queue.created",
      "queue.deleted",
    ]) {
      expect(actions, action).toContain(action);
    }
  });

  it("can't link to another workspace's groups, members or teams", async () => {
    const foreignGroup = await groups.createWorkspaceGroup(asOutsider, {
      name: "Foreign",
    });
    const foreignTeam = await teams.createWorkspaceTeam(asOutsider, {
      name: "Foreign team",
      description: null,
      memberIds: [],
    });
    await refused(
      tags.createWorkspaceTag(asOwner, {
        text: "x",
        type: "LABEL",
        anyGroup: false,
        groupIds: [foreignGroup.id],
      }),
      /no longer exist/,
    );
    await refused(
      teams.createWorkspaceTeam(asOwner, {
        name: "x",
        description: null,
        memberIds: [outsider.id],
      }),
      /Only members/,
    );
    await refused(
      queues.createWorkspaceQueue(asOwner, {
        name: "x",
        description: null,
        teamIds: [foreignTeam.id],
      }),
      /no longer exist/,
    );
  });

  it("can't read, edit or delete another workspace's items", async () => {
    const group = await groups.createWorkspaceGroup(asOwner, { name: "Mine" });
    const tag = await tags.createWorkspaceTag(asOwner, {
      text: "Mine",
      type: "LABEL",
      anyGroup: true,
      groupIds: [],
    });
    const team = await teams.createWorkspaceTeam(asOwner, {
      name: "Mine",
      description: null,
      memberIds: [],
    });
    const queue = await queues.createWorkspaceQueue(asOwner, {
      name: "Mine",
      description: null,
      teamIds: [],
    });

    // Reads are scoped.
    expect((await listGroups(otherWs)).map((g) => g.id)).not.toContain(
      group.id,
    );
    expect((await listTags(otherWs)).map((t) => t.id)).not.toContain(tag.id);
    expect((await listTeams(otherWs)).map((t) => t.id)).not.toContain(team.id);
    expect((await listQueues(otherWs)).map((q) => q.id)).not.toContain(
      queue.id,
    );

    // Writes from the other workspace find nothing.
    await refused(
      groups.renameWorkspaceGroup(asOutsider, { id: group.id, name: "Hacked" }),
    );
    await refused(groups.deleteWorkspaceGroup(asOutsider, { id: group.id }));
    await refused(
      tags.updateWorkspaceTag(asOutsider, {
        id: tag.id,
        text: "Hacked",
        type: "LABEL",
        anyGroup: true,
        groupIds: [],
      }),
    );
    await refused(tags.deleteWorkspaceTag(asOutsider, { id: tag.id }));
    await refused(
      teams.updateWorkspaceTeam(asOutsider, {
        id: team.id,
        name: "Hacked",
        description: null,
        memberIds: [],
      }),
    );
    await refused(queues.deleteWorkspaceQueue(asOutsider, { id: queue.id }));

    expect((await listGroups(ws)).find((g) => g.id === group.id)?.name).toBe(
      "Mine",
    );
    expect((await listTags(ws)).find((t) => t.id === tag.id)?.text).toBe(
      "Mine",
    );
    expect((await listTeams(ws)).find((t) => t.id === team.id)?.name).toBe(
      "Mine",
    );
    expect((await listQueues(ws)).map((q) => q.id)).toContain(queue.id);
  });

  it("the other workspace's audit log shows none of this workspace's changes", async () => {
    const theirs = await listAuditLogs(otherWs, { take: 200 });
    expect(theirs.every((l) => l.actorId === outsider.id)).toBe(true);
  });
});
