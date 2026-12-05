"use client";

import { FilmIcon, ImageOffIcon } from "lucide-react";
import { useState } from "react";

import type { InboxVisualMedia } from "@/lib/inbox/types";

/**
 * A message's visual_media. The doc warns that media in direct messages
 * can't be retrieved ("Media URLs returned for images or videos in DMs are
 * nonfunctional"), so a missing or broken URL shows a placeholder.
 */
export function MessageMedia({
  media,
  isDirectMessage,
}: {
  media: InboxVisualMedia[];
  isDirectMessage: boolean;
}) {
  if (media.length === 0) return null;
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Media">
      {media.map((item, i) => (
        <li key={i}>
          <MediaItem item={item} isDirectMessage={isDirectMessage} />
        </li>
      ))}
    </ul>
  );
}

function MediaItem({
  item,
  isDirectMessage,
}: {
  item: InboxVisualMedia;
  isDirectMessage: boolean;
}) {
  const [broken, setBroken] = useState(false);
  const label = item.mediaType === "VIDEO" ? "Video" : "Photo";
  if (!item.mediaUrl || broken) {
    return (
      <div className="flex aspect-video flex-col items-center justify-center gap-1 rounded-md border border-dashed p-2 text-center text-xs text-muted-foreground">
        <ImageOffIcon className="size-5" aria-hidden="true" />
        <span>
          {label} not available
          {isDirectMessage
            ? " (media in direct messages can't be retrieved)"
            : ""}
        </span>
      </div>
    );
  }
  return (
    <a
      href={item.mediaUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="relative block overflow-hidden rounded-md border"
    >
      {/* Network media URLs are external; next/image would need every host allow-listed. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={item.mediaUrl}
        alt={label}
        loading="lazy"
        className="aspect-video w-full object-cover"
        onError={() => setBroken(true)}
      />
      {item.mediaType === "VIDEO" ? (
        <FilmIcon
          className="absolute top-1 right-1 size-4 text-background drop-shadow"
          aria-hidden="true"
        />
      ) : null}
    </a>
  );
}
