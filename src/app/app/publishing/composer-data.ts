import "server-only";

import { formatInTimeZone } from "date-fns-tz";

import type {
  ComposerMedia,
  ComposerProfile,
  ComposerTag,
} from "@/components/publishing/composer";
import {
  BROWSER_IMAGE_TYPES,
  type MediaContentType,
} from "@/lib/media/content-types";
import { capabilitiesFor } from "@/providers/registry";
import { listGroups } from "@/server/repositories/groups";
import { listMedia } from "@/server/repositories/media";
import {
  listActiveTagsWithGroups,
  listComposerProfiles,
} from "@/server/repositories/publishing";
import { sessionMediaStorage } from "@/server/services/media/storage";

/** Library files offered in the composer's picker (newest first). */
const PICKER_FILES = 200;

/** Everything the composer needs, for the current workspace. */
export async function loadComposerData(workspaceId: string, timeZone: string) {
  const storage = await sessionMediaStorage();
  const [groups, profileRows, tagRows, mediaRows] = await Promise.all([
    listGroups(workspaceId),
    listComposerProfiles(workspaceId),
    listActiveTagsWithGroups(workspaceId),
    listMedia(workspaceId, { take: PICKER_FILES }),
  ]);

  // Only profiles whose network can publish (the doc's supported profile
  // types) can be put on a post.
  const profiles: ComposerProfile[] = profileRows
    .filter((p) => capabilitiesFor(p.providerKey, p.networkType).publish)
    .map((p) => ({
      id: p.id,
      name: p.name,
      network: p.networkType,
      groupIds: p.groups.map((g) => g.groupId),
      needsReconnect: p.connectionStatus !== "CONNECTED",
      canPostMedia: capabilitiesFor(p.providerKey, p.networkType).uploadMedia,
    }));

  const tags: ComposerTag[] = tagRows.map((t) => ({
    id: t.id,
    text: t.text,
    anyGroup: t.anyGroup,
    groupIds: t.groups.map((g) => g.groupId),
  }));

  const imagePaths = mediaRows
    .filter((m) => BROWSER_IMAGE_TYPES.has(m.contentType as MediaContentType))
    .map((m) => m.storagePath);
  const urls = await storage.signedUrls(imagePaths, 60 * 60);
  const library: ComposerMedia[] = mediaRows.map((m) => ({
    id: m.id,
    filename: m.originalFilename ?? "Untitled",
    mediaType: m.mediaType,
    previewUrl: urls.get(m.storagePath) ?? null,
  }));

  const nextMinute = new Date(Math.ceil((Date.now() + 1) / 60_000) * 60_000);
  return {
    groups: groups.map((g) => ({ id: g.id, name: g.name })),
    profiles,
    tags,
    library,
    timeZone,
    minTime: formatInTimeZone(nextMinute, timeZone, "yyyy-MM-dd'T'HH:mm"),
  };
}
