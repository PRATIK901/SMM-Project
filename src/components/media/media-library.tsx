"use client";

import {
  FileTextIcon,
  FilmIcon,
  ImageIcon,
  LinkIcon,
  SearchIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type DragEvent, useId, useRef, useState } from "react";
import { toast } from "sonner";

import {
  deleteMediaAction,
  importMediaFromUrlAction,
} from "@/app/app/media/actions";
import { FormAlert } from "@/components/forms/form-alert";
import { ConfirmButton } from "@/components/settings/confirm-button";
import { FormDialog } from "@/components/settings/form-dialog";
import { useAction } from "@/components/settings/use-action";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import type { MediaType } from "@/generated/prisma/enums";
import { MEDIA_ACCEPT, MEDIA_TYPE_LABELS } from "@/lib/media/content-types";
import { MEDIA_FILTER_TYPES } from "@/lib/media/upload";
import { cn } from "@/lib/utils";

import { uploadMediaFile } from "./upload-file";

export interface MediaCard {
  id: string;
  filename: string;
  contentType: string;
  mediaType: MediaType;
  size: string;
  added: string;
  uploadedBy: string | null;
  previewUrl: string | null;
  previewKind: "image" | "video" | null;
}

interface UploadRow {
  key: string;
  name: string;
  progress: number;
  error: string | null;
  done: boolean;
}

const TYPE_ICONS = {
  PHOTO: ImageIcon,
  VIDEO: FilmIcon,
  DOCUMENT: FileTextIcon,
};

function Preview({ item }: { item: MediaCard }) {
  const [failed, setFailed] = useState(false);
  const Icon = TYPE_ICONS[item.mediaType];
  if (item.previewUrl && !failed && item.previewKind === "image") {
    // Short-lived signed Supabase URLs: next/image's optimiser (allowed
    // hosts, caching) doesn't fit them.
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={item.previewUrl}
        alt=""
        loading="lazy"
        className="size-full object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  if (item.previewUrl && !failed && item.previewKind === "video") {
    return (
      <video
        src={`${item.previewUrl}#t=0.1`}
        preload="metadata"
        muted
        playsInline
        className="size-full object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  return <Icon className="size-10 text-muted-foreground" aria-hidden="true" />;
}

function UploadFromUrl() {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useAction();
  const inputId = useId();

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <LinkIcon aria-hidden="true" />
        Upload from a URL
      </Button>
      <FormDialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setError(null);
            setUrl("");
          }
        }}
        title="Upload from a URL"
        description="Paste a public link to a file. We download it and add it to the library (up to 50 MiB, within 30 seconds)."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            run(() => importMediaFromUrlAction({ url }), {
              success: "File added.",
              onSuccess: () => {
                setOpen(false);
                setUrl("");
              },
              onError: (r) =>
                setError(
                  r.fieldErrors?.url ?? r.error ?? "Something went wrong.",
                ),
            });
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor={inputId}>File URL</Label>
            <Input
              id={inputId}
              type="url"
              inputMode="url"
              placeholder="https://example.com/photo.jpg"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              required
            />
          </div>
          <FormAlert message={error} />
          <Button type="submit" disabled={pending}>
            {pending ? "Downloading…" : "Add file"}
          </Button>
        </form>
      </FormDialog>
    </>
  );
}

function UploadZone({ maxSize }: { maxSize: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [rows, setRows] = useState<UploadRow[]>([]);

  const update = (key: string, patch: Partial<UploadRow>) =>
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function uploadAll(files: File[]) {
    if (files.length === 0) return;
    const added = files.map((file, i) => ({
      file,
      row: {
        key: `${Date.now()}-${i}-${file.name}`,
        name: file.name,
        progress: 0,
        error: null,
        done: false,
      },
    }));
    setRows((all) => [...added.map((a) => a.row), ...all]);
    let succeeded = 0;
    // One at a time keeps memory and bandwidth predictable.
    for (const { file, row } of added) {
      const outcome = await uploadMediaFile(file, (progress) =>
        update(row.key, { progress }),
      );
      if (outcome.ok) {
        succeeded++;
        update(row.key, { progress: 1, done: true });
      } else {
        update(row.key, { error: outcome.error, done: true });
      }
    }
    if (succeeded > 0) {
      toast.success(
        succeeded === 1 ? "File uploaded." : `${succeeded} files uploaded.`,
      );
      router.refresh();
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void uploadAll(Array.from(event.dataTransfer.files));
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        data-testid="media-drop-zone"
        className={cn(
          "flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center",
          dragging ? "border-primary bg-primary/5" : "border-border",
        )}
      >
        <UploadIcon
          className="size-6 text-muted-foreground"
          aria-hidden="true"
        />
        <p className="text-sm">
          Drag and drop files here, or{" "}
          <Button
            variant="link"
            className="h-auto p-0"
            onClick={() => inputRef.current?.click()}
          >
            choose files
          </Button>
          .
        </p>
        <p className="text-xs text-muted-foreground">
          Images, videos, PDFs and SubRip subtitles, up to {maxSize} each.
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={MEDIA_ACCEPT}
          className="sr-only"
          aria-label="Choose files to upload"
          onChange={(e) => {
            void uploadAll(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </div>
      {rows.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm" aria-label="Uploads">
          {rows.map((row) => (
            <li key={row.key} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate">{row.name}</span>
              {row.error ? (
                <span className="text-destructive" role="alert">
                  {row.error}
                </span>
              ) : row.done ? (
                <span className="text-muted-foreground">Uploaded</span>
              ) : (
                <progress
                  value={row.progress}
                  max={1}
                  className="h-2 w-32"
                  aria-label={`Uploading ${row.name}`}
                />
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function MediaLibrary({
  items,
  canManage,
  maxSize,
  search,
  type,
  moreHref,
}: {
  items: MediaCard[];
  canManage: boolean;
  /** The bucket's per-file limit, formatted. */
  maxSize: string;
  search: string;
  type: MediaType | "";
  moreHref: string | null;
}) {
  const filtered = search !== "" || type !== "";

  return (
    <div className="flex flex-col gap-6">
      {canManage ? (
        <section aria-label="Upload" className="flex flex-col gap-3">
          <div className="flex justify-end">
            <UploadFromUrl />
          </div>
          <UploadZone maxSize={maxSize} />
        </section>
      ) : null}

      {/* Keyed by the current filter so "Clear" (and back/forward) resets
          the uncontrolled inputs to what the URL says. */}
      <Form
        key={`${search}|${type}`}
        action="/app/media"
        className="flex flex-wrap items-end gap-2"
        aria-label="Filter media"
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor="media-search">File name</Label>
          <Input
            id="media-search"
            name="q"
            type="search"
            defaultValue={search}
            placeholder="Search by file name"
            className="w-64"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="media-type">Type</Label>
          <NativeSelect id="media-type" name="type" defaultValue={type}>
            <NativeSelectOption value="">All types</NativeSelectOption>
            {MEDIA_FILTER_TYPES.map((t) => (
              <NativeSelectOption key={t} value={t}>
                {MEDIA_TYPE_LABELS[t]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" variant="secondary">
          <SearchIcon aria-hidden="true" />
          Search
        </Button>
        {filtered ? (
          <Link
            href="/app/media"
            className={buttonVariants({ variant: "ghost" })}
          >
            Clear
          </Link>
        ) : null}
      </Form>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {filtered ? "No files match." : "No files yet."}
        </p>
      ) : (
        <ul
          aria-label="Media files"
          className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
        >
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col overflow-hidden rounded-lg border bg-card"
              aria-label={item.filename}
            >
              <div className="flex aspect-square items-center justify-center bg-muted">
                <Preview item={item} />
              </div>
              <div className="flex flex-1 flex-col gap-1 p-2">
                <p
                  className="truncate text-sm font-medium"
                  title={item.filename}
                >
                  {item.filename}
                </p>
                <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                  <Badge variant="secondary">
                    {MEDIA_TYPE_LABELS[item.mediaType]}
                  </Badge>
                  <span>{item.size}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {item.added}
                  {item.uploadedBy ? ` · ${item.uploadedBy}` : ""}
                </p>
                {canManage ? (
                  <div className="mt-auto flex justify-end">
                    <ConfirmButton
                      label={<Trash2Icon aria-hidden="true" />}
                      triggerLabel={`Delete ${item.filename}`}
                      title={`Delete ${item.filename}?`}
                      description="The file is removed from the library and from any draft or sent post that uses it. Files used by a scheduled post can't be deleted."
                      confirmLabel="Delete file"
                      success="File deleted."
                      action={() => deleteMediaAction({ mediaId: item.id })}
                    />
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      {moreHref ? (
        <div>
          <Link
            href={moreHref}
            className={buttonVariants({ variant: "outline", size: "sm" })}
            scroll={false}
          >
            Show more
          </Link>
        </div>
      ) : null}
    </div>
  );
}
