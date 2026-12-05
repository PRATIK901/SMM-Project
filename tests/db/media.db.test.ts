/**
 * Media library against the LIVE database (npm run test:db): upload
 * verification by bytes, URL import, delete rules, workspace isolation, and
 * the Supabase Storage policies on the real bucket (checked in SQL as the
 * `authenticated` role, inside a transaction that is rolled back).
 * File bytes go to an in-memory fake; everything created is deleted after.
 */
import { randomUUID } from "node:crypto";

import { config } from "dotenv";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

config({ path: [".env.local", ".env"], quiet: true });

const { getDb } = await import("@/server/db");
const { UserError } = await import("@/server/user-error");
const { upsertUserFromAuth } = await import("@/server/repositories/users");
const { createWorkspaceForUser } = await import("@/server/services/onboarding");
const mediaRepo = await import("@/server/repositories/media");
const library = await import("@/server/services/media/library");
const { createProfile } = await import("@/server/repositories/social-profiles");
const { createPlannedPost } = await import("@/server/repositories/demo-data");
const { SNIFF_BYTES } = await import("@/lib/media/content-types");

type Actor = import("@/server/services/actor").Actor;
type MediaStorage = import("@/server/services/media/storage").MediaStorage;

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET!;
const run = randomUUID().slice(0, 8);
const created = { users: [] as string[], workspaces: [] as string[] };
const authIds = new Map<string, string>();
let asA: Actor;
let asB: Actor;

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
]);
const PDF = new TextEncoder().encode("%PDF-1.7\n%test\n");
const TEXT = new TextEncoder().encode("just some text, renamed to .png");

/** In-memory stand-in for the Supabase bucket. */
function fakeStorage(limit = 1000) {
  const files = new Map<string, { bytes: Uint8Array; contentType: string }>();
  const storage: MediaStorage = {
    bucket: "fake",
    fileSizeLimit: async () => limit,
    stat: async (workspaceId, path) => {
      if (!path.startsWith(`${workspaceId}/`)) return null;
      const f = files.get(path);
      return f
        ? { sizeBytes: f.bytes.byteLength, contentType: f.contentType }
        : null;
    },
    head: async (path) => files.get(path)!.bytes.subarray(0, SNIFF_BYTES),
    read: async (path) => files.get(path)!.bytes,
    upload: async (path, bytes, contentType) => {
      if (files.has(path)) throw new Error("exists");
      files.set(path, { bytes, contentType });
    },
    remove: async (paths) => {
      for (const p of paths) files.delete(p);
    },
    signedUrls: async (paths) =>
      new Map(paths.map((p) => [p, `https://signed.example/${p}`])),
  };
  return { storage, files };
}

async function makeActor(label: string): Promise<Actor> {
  const authUserId = randomUUID();
  const { user } = await upsertUserFromAuth({
    authUserId,
    email: `media-${label}-${run}@test.invalid`,
    name: `Media ${label}`,
  });
  created.users.push(user.id);
  authIds.set(user.id, authUserId);
  const workspace = await createWorkspaceForUser(user, {
    name: `Media ${label}`,
    timezone: "UTC",
  });
  created.workspaces.push(workspace.id);
  return { workspaceId: workspace.id, userId: user.id, role: "OWNER" };
}

/** Simulates the browser's direct upload, then runs the server's check. */
async function upload(
  actor: Actor,
  fake: ReturnType<typeof fakeStorage>,
  bytes: Uint8Array,
  filename: string,
) {
  const prepared = await library.prepareMediaUpload(
    actor,
    { sizeBytes: bytes.byteLength },
    fake.storage,
  );
  await fake.storage.upload(prepared.path, bytes, "application/octet-stream");
  return {
    prepared,
    result: library.completeMediaUpload(
      actor,
      { mediaId: prepared.mediaId, filename },
      fake.storage,
    ),
  };
}

async function refused(promise: Promise<unknown>, message?: RegExp) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(UserError);
  if (message) expect((error as Error).message).toMatch(message);
}

beforeAll(async () => {
  asA = await makeActor("a");
  asB = await makeActor("b");
});

afterAll(async () => {
  const db = getDb();
  await db.auditLog.deleteMany({ where: { actorId: { in: created.users } } });
  await db.workspace.deleteMany({ where: { id: { in: created.workspaces } } });
  await db.user.deleteMany({ where: { id: { in: created.users } } });
  await db.$disconnect();
});

describe("uploads", () => {
  it("records a file whose bytes are a supported type", async () => {
    const fake = fakeStorage();
    const { prepared, result } = await upload(asA, fake, PNG, "logo.png");
    const saved = await result;
    expect(saved).toMatchObject({
      mediaType: "PHOTO",
      contentType: "image/png",
    });
    expect(prepared.path).toBe(`${asA.workspaceId}/${prepared.mediaId}`);
    expect(prepared.resumable).toBe(false);

    const row = await getDb().mediaAsset.findUniqueOrThrow({
      where: { id: prepared.mediaId },
    });
    expect(row).toMatchObject({
      workspaceId: asA.workspaceId,
      storagePath: prepared.path,
      contentType: "image/png",
      sizeBytes: BigInt(PNG.byteLength),
      originalFilename: "logo.png",
      mediaType: "PHOTO",
      uploadedById: asA.userId,
    });
    const audit = await getDb().auditLog.findFirst({
      where: { workspaceId: asA.workspaceId, action: "media.uploaded" },
    });
    expect(audit?.entityId).toBe(prepared.mediaId);

    // Completing the same upload twice doesn't add it twice.
    await refused(
      library.completeMediaUpload(
        asA,
        { mediaId: prepared.mediaId, filename: "logo.png" },
        fake.storage,
      ),
      /already in the library/,
    );
  });

  it("uses the bytes, not the name: a renamed text file is rejected and deleted", async () => {
    const fake = fakeStorage();
    const { prepared, result } = await upload(asA, fake, TEXT, "photo.png");
    await refused(result, /isn't supported/);
    expect(fake.files.has(prepared.path)).toBe(false);
    expect(
      await mediaRepo.findMedia(asA.workspaceId, prepared.mediaId),
    ).toBeNull();
  });

  it("a PDF named .jpg is stored as a PDF document", async () => {
    const fake = fakeStorage();
    const { result } = await upload(asA, fake, PDF, "scan.jpg");
    expect(await result).toMatchObject({
      contentType: "application/pdf",
      mediaType: "DOCUMENT",
    });
  });

  it("refuses files over the bucket's limit, before and after upload", async () => {
    const fake = fakeStorage(10);
    await refused(
      library.prepareMediaUpload(asA, { sizeBytes: 11 }, fake.storage),
      /largest file you can upload is 10 B/,
    );
    // A browser that uploads more than it announced is caught on completion.
    const big = fakeStorage(1000);
    const prepared = await library.prepareMediaUpload(
      asA,
      { sizeBytes: 5 },
      big.storage,
    );
    await big.storage.upload(prepared.path, new Uint8Array(1001), "image/png");
    await refused(
      library.completeMediaUpload(
        asA,
        { mediaId: prepared.mediaId, filename: "x.png" },
        big.storage,
      ),
      /largest file/,
    );
    expect(big.files.has(prepared.path)).toBe(false);
  });

  it("marks files over 50 MiB for resumable upload", async () => {
    const fake = fakeStorage(200 * 1024 * 1024);
    const small = await library.prepareMediaUpload(
      asA,
      { sizeBytes: 50 * 1024 * 1024 },
      fake.storage,
    );
    const large = await library.prepareMediaUpload(
      asA,
      { sizeBytes: 50 * 1024 * 1024 + 1 },
      fake.storage,
    );
    expect(small.resumable).toBe(false);
    expect(large.resumable).toBe(true);
  });

  it("can't complete an upload in another workspace's folder", async () => {
    const fake = fakeStorage();
    const { prepared } = await upload(asB, fake, PNG, "b.png");
    // A's workspace looks for <A>/<id>, which doesn't exist.
    await refused(
      library.completeMediaUpload(
        asA,
        { mediaId: prepared.mediaId, filename: "stolen.png" },
        fake.storage,
      ),
      /didn't finish/,
    );
    expect(
      await mediaRepo.findStoredObject(asA.workspaceId, BUCKET, prepared.path),
    ).toBeNull();
  });
});

describe("upload from a URL", () => {
  it("stores what the server downloaded, typed by its bytes", async () => {
    const fake = fakeStorage();
    const saved = await library.importMediaFromUrl(
      asA,
      { url: "https://files.example/menu" },
      fake.storage,
      async (_url, options) => {
        expect(options.maxBytes).toBe(1000);
        expect(options.timeoutMs).toBe(30_000);
        return { bytes: PDF, filename: "menu" };
      },
    );
    expect(saved).toMatchObject({ contentType: "application/pdf" });
    expect(fake.files.get(`${asA.workspaceId}/${saved.id}`)?.contentType).toBe(
      "application/pdf",
    );
    const audit = await getDb().auditLog.findFirst({
      where: { workspaceId: asA.workspaceId, action: "media.imported" },
    });
    expect(audit?.metadata).toMatchObject({
      url: "https://files.example/menu",
    });
  });

  it("rejects unsupported bytes without storing anything", async () => {
    const fake = fakeStorage();
    await refused(
      library.importMediaFromUrl(
        asA,
        { url: "https://files.example/page.html" },
        fake.storage,
        async () => ({ bytes: TEXT, filename: "page.html" }),
      ),
      /isn't supported/,
    );
    expect(fake.files.size).toBe(0);
  });
});

describe("listing", () => {
  it("searches by file name and filters by type, within the workspace", async () => {
    const fake = fakeStorage();
    await (
      await upload(asA, fake, PNG, "Summer-Banner.png")
    ).result;
    await (
      await upload(asB, fake, PNG, "summer-other-workspace.png")
    ).result;

    const found = await library.listMediaPage(
      asA.workspaceId,
      { search: "summer", take: 10 },
      fake.storage,
    );
    expect(found.items.map((i) => i.filename)).toEqual(["Summer-Banner.png"]);
    expect(found.items[0]!.previewKind).toBe("image");
    expect(found.items[0]!.previewUrl).toContain("signed.example");

    const docs = await library.listMediaPage(
      asA.workspaceId,
      { mediaType: "DOCUMENT", take: 50 },
      fake.storage,
    );
    expect(docs.items.length).toBeGreaterThan(0);
    expect(docs.items.every((i) => i.mediaType === "DOCUMENT")).toBe(true);
    expect(docs.items.every((i) => i.previewUrl === null)).toBe(true);

    const all = await library.listMediaPage(
      asA.workspaceId,
      { take: 1 },
      fake.storage,
    );
    expect(all.items).toHaveLength(1);
    expect(all.hasMore).toBe(true);
  });
});

describe("delete", () => {
  async function postWith(actor: Actor, mediaId: string, scheduled: boolean) {
    const db = getDb();
    const group = await db.group.create({
      data: { workspaceId: actor.workspaceId, name: `G ${randomUUID()}` },
    });
    const profile = await createProfile(actor.workspaceId, {
      networkType: "INSTAGRAM",
      name: "Test",
      nativeName: null,
      nativeId: randomUUID(),
      providerKey: "demo",
      groupIds: [group.id],
    });
    const post = await createPlannedPost(actor.workspaceId, {
      groupId: group.id,
      profileIds: [profile.id],
      text: "Hello",
      createdById: actor.userId,
      scheduledTime: scheduled
        ? new Date(Math.ceil(Date.now() / 60_000) * 60_000 + 86_400_000)
        : null,
    });
    await db.publishingPostMedia.create({
      data: {
        workspaceId: actor.workspaceId,
        publishingPostId: post.id,
        mediaAssetId: mediaId,
        position: 0,
      },
    });
    return post.id;
  }

  it("is blocked while a scheduled post uses the file", async () => {
    const fake = fakeStorage();
    const { prepared, result } = await upload(asA, fake, PNG, "scheduled.png");
    await result;
    await postWith(asA, prepared.mediaId, true);
    await refused(
      library.deleteMedia(asA, { mediaId: prepared.mediaId }, fake.storage),
      /used by 1 scheduled post/,
    );
    expect(fake.files.has(prepared.path)).toBe(true);
  });

  it("removes the file from drafts, then deletes it and its stored bytes", async () => {
    const fake = fakeStorage();
    const { prepared, result } = await upload(asA, fake, PNG, "draft.png");
    await result;
    const postId = await postWith(asA, prepared.mediaId, false);
    await library.deleteMedia(asA, { mediaId: prepared.mediaId }, fake.storage);
    expect(
      await mediaRepo.findMedia(asA.workspaceId, prepared.mediaId),
    ).toBeNull();
    expect(fake.files.has(prepared.path)).toBe(false);
    expect(
      await getDb().publishingPostMedia.count({
        where: { publishingPostId: postId },
      }),
    ).toBe(0);
    expect(
      await getDb().auditLog.count({
        where: { workspaceId: asA.workspaceId, action: "media.deleted" },
      }),
    ).toBe(1);
  });

  it("another workspace can't delete or see it", async () => {
    const fake = fakeStorage();
    const { prepared, result } = await upload(asA, fake, PNG, "mine.png");
    await result;
    await refused(
      library.deleteMedia(asB, { mediaId: prepared.mediaId }, fake.storage),
      /no longer exists/,
    );
    expect(
      await mediaRepo.findMedia(asB.workspaceId, prepared.mediaId),
    ).toBeNull();
    expect(
      await mediaRepo.deleteMediaAsset(asB.workspaceId, prepared.mediaId),
    ).toBe(0);
    expect(
      await mediaRepo.findMedia(asA.workspaceId, prepared.mediaId),
    ).not.toBeNull();
  });
});

describe("Supabase Storage bucket and policies", () => {
  it("the bucket is private and limited to the documented types", async () => {
    const rows = await getDb().$queryRaw<
      { public: boolean; allowed_mime_types: string[] }[]
    >`select public, allowed_mime_types from storage.buckets where id = ${BUCKET}`;
    expect(rows[0]?.public).toBe(false);
    expect(rows[0]?.allowed_mime_types).toHaveLength(21);
    expect(await mediaRepo.findBucketFileSizeLimit(BUCKET)).toBeGreaterThan(0);
  });

  /** Runs `fn` as a signed-in Supabase user, in a rolled-back transaction. */
  async function asUser(
    userId: string,
    fn: (
      q: (sql: string, params?: unknown[]) => Promise<pg.QueryResult>,
    ) => Promise<void>,
  ) {
    const client = new pg.Client({ connectionString: process.env.DIRECT_URL });
    await client.connect();
    try {
      await client.query("begin");
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: authIds.get(userId), role: "authenticated" }),
      ]);
      await client.query("set local role authenticated");
      let n = 0;
      await fn(async (sql, params) => {
        // Savepoints let a refused statement fail without ending the test.
        const sp = `s${n++}`;
        await client.query(`savepoint ${sp}`);
        try {
          const result = await client.query(sql, params);
          await client.query(`release savepoint ${sp}`);
          return result;
        } catch (error) {
          await client.query(`rollback to savepoint ${sp}`);
          throw error;
        }
      });
    } finally {
      await client.query("rollback").catch(() => undefined);
      await client.end();
    }
  }

  const insert = (folder: string) =>
    [
      "insert into storage.objects (bucket_id, name) values ($1, $2)",
      [BUCKET, `${folder}/${randomUUID()}`],
    ] as [string, unknown[]];

  it("members write and read only under their workspace's folder", async () => {
    await asUser(asA.userId, async (q) => {
      await expect(q(...insert(asA.workspaceId))).resolves.toBeDefined();
      await expect(q(...insert(asB.workspaceId))).rejects.toThrow(
        /row-level security/,
      );
      await expect(q(...insert("not-a-workspace"))).rejects.toThrow(
        /row-level security/,
      );
      const visible = await q(
        "select name from storage.objects where bucket_id = $1",
        [BUCKET],
      );
      expect(
        visible.rows.every((r: { name: string }) =>
          r.name.startsWith(`${asA.workspaceId}/`),
        ),
      ).toBe(true);
    });
  });

  it("a viewer reads but can't upload; other workspaces can't read", async () => {
    const { user } = await upsertUserFromAuth({
      authUserId: randomUUID(),
      email: `media-viewer-${run}@test.invalid`,
      name: "Viewer",
    });
    created.users.push(user.id);
    authIds.set(user.id, user.authUserId);
    await getDb().membership.create({
      data: { workspaceId: asA.workspaceId, userId: user.id, role: "VIEWER" },
    });
    const claims = (userId: string) =>
      JSON.stringify({ sub: authIds.get(userId), role: "authenticated" });
    const path = `${asA.workspaceId}/${randomUUID()}`;
    const count =
      "select count(*)::int as n from storage.objects where bucket_id = $1 and name = $2";

    await asUser(asA.userId, async (q) => {
      await q("insert into storage.objects (bucket_id, name) values ($1, $2)", [
        BUCKET,
        path,
      ]);
      // Same transaction, now signed in as the viewer.
      await q("select set_config('request.jwt.claims', $1, true)", [
        claims(user.id),
      ]);
      expect((await q(count, [BUCKET, path])).rows[0].n).toBe(1);
      await expect(q(...insert(asA.workspaceId))).rejects.toThrow(
        /row-level security/,
      );
      // And as the owner of another workspace.
      await q("select set_config('request.jwt.claims', $1, true)", [
        claims(asB.userId),
      ]);
      expect((await q(count, [BUCKET, path])).rows[0].n).toBe(0);
    });
  });

  it("a signed-out user can do nothing", async () => {
    const client = new pg.Client({ connectionString: process.env.DIRECT_URL });
    await client.connect();
    try {
      await client.query("begin");
      await client.query("set local role anon");
      await expect(client.query(...insert(asA.workspaceId))).rejects.toThrow();
    } finally {
      await client.query("rollback").catch(() => undefined);
      await client.end();
    }
  });
});
