import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getPublicEnv } from "@/lib/env";
import { getServerEnv } from "@/server/env";

/**
 * The media bucket reached with the project's secret key, for background
 * jobs (no signed-in user): reading files to publish them and deleting
 * orphaned uploads. The secret key bypasses Row Level Security and storage
 * policies, so callers pass only paths inside one workspace's folder, which
 * every function here checks. Null when SUPABASE_SECRET_KEY isn't set.
 */
export interface BackgroundMediaStorage {
  read(workspaceId: string, path: string): Promise<Uint8Array>;
  remove(workspaceId: string, paths: string[]): Promise<void>;
}

function assertInWorkspace(workspaceId: string, path: string) {
  if (!path.startsWith(`${workspaceId}/`) || path.includes("..")) {
    throw new Error("Refusing a storage path outside the workspace's folder.");
  }
}

export function backgroundMediaStorage(): BackgroundMediaStorage | null {
  const { SUPABASE_SECRET_KEY, SUPABASE_STORAGE_BUCKET } = getServerEnv();
  if (!SUPABASE_SECRET_KEY) return null;
  const supabase = createClient(
    getPublicEnv().NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SECRET_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const files = () => supabase.storage.from(SUPABASE_STORAGE_BUCKET);
  return {
    async read(workspaceId, path) {
      assertInWorkspace(workspaceId, path);
      const { data, error } = await files().download(path);
      if (error) throw error;
      return new Uint8Array(await data.arrayBuffer());
    },
    async remove(workspaceId, paths) {
      if (paths.length === 0) return;
      for (const path of paths) assertInWorkspace(workspaceId, path);
      const { error } = await files().remove(paths);
      if (error) throw error;
    },
  };
}
