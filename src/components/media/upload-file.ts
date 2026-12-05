"use client";

import * as tus from "tus-js-client";

import {
  completeMediaUploadAction,
  prepareMediaUploadAction,
} from "@/app/app/media/actions";
import type { ActionResult } from "@/lib/action-result";
import { getPublicEnv } from "@/lib/env";
import { SNIFF_BYTES, sniffContentType } from "@/lib/media/content-types";
import { resumableUploadEndpoint } from "@/lib/media/resumable";
import { RESUMABLE_CHUNK_BYTES } from "@/lib/media/upload";
import { createClient } from "@/lib/supabase/client";

export interface UploadedAsset {
  id: string;
  mediaType: "PHOTO" | "VIDEO" | "DOCUMENT";
  contentType: string;
}

export type UploadOutcome =
  { ok: true; asset: UploadedAsset } | { ok: false; error: string };

function errorOf(result: Extract<ActionResult, { ok: false }>): string {
  return (
    result.error ??
    Object.values(result.fieldErrors ?? {})[0] ??
    "Something went wrong."
  );
}

/** Supabase resumable upload, as in Supabase's "Resumable Uploads" guide. */
async function uploadResumable(
  file: File,
  bucket: string,
  path: string,
  contentType: string,
  onProgress: (fraction: number) => void,
): Promise<void> {
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Your session has expired. Log in again.");

  await new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(file, {
      endpoint: resumableUploadEndpoint(
        getPublicEnv().NEXT_PUBLIC_SUPABASE_URL,
      ),
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: { authorization: `Bearer ${token}` },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      metadata: { bucketName: bucket, objectName: path, contentType },
      chunkSize: RESUMABLE_CHUNK_BYTES,
      onError: reject,
      onProgress: (sent, total) => onProgress(total ? sent / total : 0),
      onSuccess: () => resolve(),
    });
    void upload.findPreviousUploads().then((previous) => {
      if (previous[0]) upload.resumeFromPreviousUpload(previous[0]);
      upload.start();
    }, reject);
  });
}

/**
 * Uploads one file to the library: checks its bytes in the browser (the
 * server checks them again), asks the server where to put it, uploads it
 * straight to Supabase Storage as the signed-in user, then has the server
 * verify and record it.
 */
export async function uploadMediaFile(
  file: File,
  onProgress: (fraction: number) => void,
): Promise<UploadOutcome> {
  const head = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer());
  const contentType = sniffContentType(head);
  if (!contentType) {
    return { ok: false, error: "That file type isn't supported." };
  }

  const prepared = await prepareMediaUploadAction({
    filename: file.name,
    sizeBytes: file.size,
    contentType,
  });
  if (!prepared.ok) return { ok: false, error: errorOf(prepared) };
  const { bucket, path, mediaId, resumable } = prepared.data;

  try {
    if (resumable) {
      await uploadResumable(file, bucket, path, contentType, onProgress);
    } else {
      const { error } = await createClient()
        .storage.from(bucket)
        .upload(path, file, { contentType, upsert: false });
      if (error) throw error;
      onProgress(1);
    }
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error && error.message
          ? `Upload failed: ${error.message}`
          : "Upload failed.",
    };
  }

  const completed = await completeMediaUploadAction({
    mediaId,
    filename: file.name,
  });
  return completed.ok
    ? { ok: true, asset: completed.data }
    : { ok: false, error: errorOf(completed) };
}
