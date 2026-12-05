import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/app/page-header";
import { FormAlert } from "@/components/forms/form-alert";
import { type MediaCard, MediaLibrary } from "@/components/media/media-library";
import { MediaRulesNote } from "@/components/media/media-rules-note";
import type { MediaType } from "@/generated/prisma/enums";
import { can } from "@/lib/auth/permissions";
import { formatForUser } from "@/lib/dates";
import { formatBytes } from "@/lib/media/content-types";
import { MEDIA_FILTER_TYPES, MEDIA_PAGE_SIZE } from "@/lib/media/upload";
import { requireWorkspacePage } from "@/server/auth/responses";
import { listMediaPage } from "@/server/services/media/library";
import {
  sessionMediaStorage,
  StorageNotSetUpError,
} from "@/server/services/media/storage";

export const metadata: Metadata = { title: "Media" };

/** Show-more grows the page in steps, up to this many files. */
const MAX_SHOWN = MEDIA_PAGE_SIZE * 10;

function one(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

async function Content({ searchParams }: PageProps<"/app/media">) {
  const { workspace, role } = await requireWorkspacePage();
  const params = await searchParams;
  const search = one(params.q).trim().slice(0, 200);
  const typeParam = one(params.type);
  const type = (MEDIA_FILTER_TYPES as readonly string[]).includes(typeParam)
    ? (typeParam as MediaType)
    : "";
  const shown = Math.min(
    Math.max(Number.parseInt(one(params.limit), 10) || MEDIA_PAGE_SIZE, 1),
    MAX_SHOWN,
  );

  const storage = await sessionMediaStorage();
  let maxBytes: number;
  try {
    maxBytes = await storage.fileSizeLimit();
  } catch (error) {
    if (error instanceof StorageNotSetUpError) {
      return <FormAlert message={error.message} />;
    }
    throw error;
  }

  const { items, hasMore } = await listMediaPage(
    workspace.id,
    { search, mediaType: type || undefined, take: shown },
    storage,
  );

  const cards: MediaCard[] = items.map((m) => ({
    id: m.id,
    filename: m.filename,
    contentType: m.contentType,
    mediaType: m.mediaType,
    size: formatBytes(m.sizeBytes),
    added: formatForUser(m.createdAt, workspace.timezone, "PP"),
    uploadedBy: m.uploadedBy,
    previewUrl: m.previewUrl,
    previewKind: m.previewKind,
  }));

  let moreHref: string | null = null;
  if (hasMore && shown < MAX_SHOWN) {
    const next = new URLSearchParams();
    if (search) next.set("q", search);
    if (type) next.set("type", type);
    next.set("limit", String(shown + MEDIA_PAGE_SIZE));
    moreHref = `/app/media?${next.toString()}`;
  }

  return (
    <MediaLibrary
      items={cards}
      canManage={can(role, "publishing.manage")}
      maxSize={formatBytes(maxBytes)}
      search={search}
      type={type}
      moreHref={moreHref}
    />
  );
}

function Fallback() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      <div className="h-32 animate-pulse rounded-lg bg-muted" />
      <div className="h-64 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}

export default function MediaPage(props: PageProps<"/app/media">) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Media"
        description="Images, videos and documents for your posts, shared by everyone in the workspace."
      />
      <MediaRulesNote />
      <Suspense fallback={<Fallback />}>
        <Content {...props} />
      </Suspense>
    </div>
  );
}
