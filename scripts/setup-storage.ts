/**
 * Creates (or updates) this environment's private media bucket in Supabase
 * Storage and the storage policies that keep each workspace's files apart.
 * Idempotent: run it once per environment, and again after changing the
 * bucket's file size limit.
 *
 *   npm run storage:setup
 *
 * Reads DIRECT_URL, SUPABASE_STORAGE_BUCKET and MEDIA_MAX_FILE_SIZE_MB from
 * .env.local (or the environment). Policies follow Supabase's Storage access
 * control guide: object paths start with the workspace id
 * (`<workspaceId>/<mediaId>`), `storage.foldername(name)[1]` is that id, and
 * a SECURITY DEFINER helper looks up the signed-in user's role in it.
 *
 * - SELECT (read, signed URLs): any member of the workspace.
 * - INSERT (upload): OWNER, ADMIN or MEMBER (the "publishing.manage" roles).
 * - DELETE: OWNER, ADMIN or MEMBER.
 * - No UPDATE policy: files are never overwritten (uploads don't upsert).
 */
import { config } from "dotenv";
import pg from "pg";

import { SUPPORTED_MEDIA_CONTENT_TYPES } from "../src/lib/media/content-types";
import { storageSetupSql } from "./storage-setup-sql";

config({ path: ".env.local", quiet: true });

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} is not set. See .env.example.`);
    process.exit(1);
  }
  return value;
}

async function main() {
  const connectionString = required("DIRECT_URL");
  const bucket = required("SUPABASE_STORAGE_BUCKET");
  const maxMb = Number(required("MEDIA_MAX_FILE_SIZE_MB"));
  if (!Number.isInteger(maxMb) || maxMb <= 0) {
    console.error("MEDIA_MAX_FILE_SIZE_MB must be a whole number above 0.");
    process.exit(1);
  }
  const fileSizeLimit = maxMb * 1024 * 1024;

  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query("begin");
    for (const statement of storageSetupSql(bucket)) {
      await client.query(statement);
    }
    await client.query(
      `insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
       values ($1, $1, false, $2, $3)
       on conflict (id) do update
         set public = false,
             file_size_limit = excluded.file_size_limit,
             allowed_mime_types = excluded.allowed_mime_types`,
      [bucket, fileSizeLimit, [...SUPPORTED_MEDIA_CONTENT_TYPES]],
    );
    await client.query("commit");
    console.log(
      `Bucket "${bucket}" is private, limited to ${maxMb} MiB per file, with workspace policies.`,
    );
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
