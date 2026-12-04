/**
 * Tenant isolation against the LIVE database (npm run test:db).
 *
 * Everything runs inside one transaction that is always rolled back, so the
 * database is left unchanged. Needs DATABASE_URL in .env.local.
 *
 * Proves Postgres itself refuses rows that link one workspace's data to
 * another's (composite foreign keys), and that same-workspace links work.
 */
import { randomUUID } from "node:crypto";

import { config } from "dotenv";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

config({ path: [".env.local", ".env"], quiet: true });

const FOREIGN_KEY_VIOLATION = "23503";

const client = new Client({ connectionString: process.env.DATABASE_URL });

interface Tenant {
  workspaceId: string;
  groupId: string;
  tagId: string;
  profileId: string;
  postId: string;
}

let a: Tenant;
let b: Tenant;

async function insert(table: string, row: Record<string, unknown>) {
  const id = randomUUID();
  const data: Record<string, unknown> = { id, updatedAt: new Date(), ...row };
  const cols = Object.keys(data);
  await client.query(
    `INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(", ")})
     VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")})`,
    Object.values(data),
  );
  return id;
}

async function createTenant(planId: string, label: string): Promise<Tenant> {
  const workspaceId = await insert("workspaces", {
    name: `Isolation test ${label}`,
    slug: `isolation-test-${label}-${randomUUID()}`,
    planId,
  });
  const groupId = await insert("groups", { workspaceId, name: "Group" });
  const tagId = await insert("tags", {
    workspaceId,
    text: "tag",
    type: "LABEL",
  });
  const profileId = await insert("social_profiles", {
    workspaceId,
    networkType: "BLUESKY",
    name: "Profile",
    nativeId: randomUUID(),
    providerKey: "demo",
  });
  const postId = await insert("publishing_posts", { workspaceId, groupId });
  return { workspaceId, groupId, tagId, profileId, postId };
}

/** Runs `fn` in a savepoint; returns the Postgres error code, or null on success. */
async function attempt(fn: () => Promise<unknown>): Promise<string | null> {
  await client.query("SAVEPOINT attempt");
  try {
    await fn();
    await client.query("RELEASE SAVEPOINT attempt");
    return null;
  } catch (error) {
    await client.query("ROLLBACK TO SAVEPOINT attempt");
    return (error as { code?: string }).code ?? "unknown";
  }
}

beforeAll(async () => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  await client.connect();
  await client.query("BEGIN");
  const plan = await client.query<{ id: string }>(
    `SELECT id FROM "plans" LIMIT 1`,
  );
  if (!plan.rows[0]) throw new Error("No plans found. Run npm run db:seed.");
  a = await createTenant(plan.rows[0].id, "a");
  b = await createTenant(plan.rows[0].id, "b");
});

afterAll(async () => {
  await client.query("ROLLBACK").catch(() => undefined);
  await client.end();
});

const message = (workspaceId: string, profileId: string, extra = {}) => ({
  workspaceId,
  profileId,
  guid: randomUUID(),
  network: "BLUESKY",
  postType: "BLUESKY_POST",
  createdTime: new Date(),
  ...extra,
});

describe("database refuses cross-workspace links", () => {
  it("allows a message on the workspace's own profile", async () => {
    expect(
      await attempt(() =>
        insert("messages", message(a.workspaceId, a.profileId)),
      ),
    ).toBeNull();
  });

  it("refuses a message on another workspace's profile", async () => {
    expect(
      await attempt(() =>
        insert("messages", message(a.workspaceId, b.profileId)),
      ),
    ).toBe(FOREIGN_KEY_VIOLATION);
  });

  it("refuses a message linked to another workspace's publishing post", async () => {
    const row = message(a.workspaceId, a.profileId, {
      publishingPostId: b.postId,
    });
    expect(await attempt(() => insert("messages", row))).toBe(
      FOREIGN_KEY_VIOLATION,
    );
  });

  it("refuses a publishing post in another workspace's group", async () => {
    const row = { workspaceId: a.workspaceId, groupId: b.groupId };
    expect(await attempt(() => insert("publishing_posts", row))).toBe(
      FOREIGN_KEY_VIOLATION,
    );
  });

  it("refuses tagging a post with another workspace's tag", async () => {
    const tagLink = (tagId: string) =>
      client.query(
        `INSERT INTO "publishing_post_tags" ("workspaceId", "publishingPostId", "tagId") VALUES ($1, $2, $3)`,
        [a.workspaceId, a.postId, tagId],
      );
    expect(await attempt(() => tagLink(b.tagId))).toBe(FOREIGN_KEY_VIOLATION);
    expect(await attempt(() => tagLink(a.tagId))).toBeNull();
  });

  it("refuses re-pointing an existing row at another workspace's data", async () => {
    const update = () =>
      client.query(
        `UPDATE "publishing_posts" SET "groupId" = $1 WHERE id = $2`,
        [b.groupId, a.postId],
      );
    expect(await attempt(update)).toBe(FOREIGN_KEY_VIOLATION);
  });
});
