"use server";

import {
  completeUploadSchema,
  deleteMediaSchema,
  importUrlSchema,
  prepareUploadSchema,
} from "@/lib/media/upload";
import { workspaceAction } from "@/server/actions";
import { actorFrom } from "@/server/services/actor";
import {
  completeMediaUpload,
  deleteMedia,
  importMediaFromUrl,
  prepareMediaUpload,
} from "@/server/services/media/library";
import { sessionMediaStorage } from "@/server/services/media/storage";

// Uploading and deleting media is part of publishing (MEMBER and up), the
// same roles the bucket's storage policies let write.

export async function prepareMediaUploadAction(input: unknown) {
  return workspaceAction(
    "publishing.manage",
    prepareUploadSchema,
    input,
    async (ctx, data) =>
      prepareMediaUpload(actorFrom(ctx), data, await sessionMediaStorage()),
  );
}

export async function completeMediaUploadAction(input: unknown) {
  return workspaceAction(
    "publishing.manage",
    completeUploadSchema,
    input,
    async (ctx, data) =>
      completeMediaUpload(actorFrom(ctx), data, await sessionMediaStorage()),
  );
}

export async function importMediaFromUrlAction(input: unknown) {
  return workspaceAction(
    "publishing.manage",
    importUrlSchema,
    input,
    async (ctx, data) =>
      importMediaFromUrl(actorFrom(ctx), data, await sessionMediaStorage()),
  );
}

export async function deleteMediaAction(input: unknown) {
  return workspaceAction(
    "publishing.manage",
    deleteMediaSchema,
    input,
    async (ctx, data) => {
      await deleteMedia(actorFrom(ctx), data, await sessionMediaStorage());
    },
  );
}
