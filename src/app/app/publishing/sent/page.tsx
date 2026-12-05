import { FileTextIcon, FilmIcon, ImageIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/app/page-header";
import { NetworkBadge } from "@/components/publishing/network-badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatForUser } from "@/lib/dates";
import {
  BROWSER_IMAGE_TYPES,
  type MediaContentType,
} from "@/lib/media/content-types";
import { getMetricCatalog } from "@/lib/metrics/catalog";
import { NETWORK_LABELS } from "@/providers/networks";
import { requireWorkspacePage } from "@/server/auth/responses";
import { listSentDeliveries } from "@/server/repositories/publishing";
import { sessionMediaStorage } from "@/server/services/media/storage";

import { PublishingFallback } from "../publishing-fallback";
import { PublishingTabs } from "../publishing-tabs";

export const metadata: Metadata = { title: "Sent posts" };

const PAGE_SIZE = 50;
/** Metrics shown per row; the full set comes with Reports (Part 11). */
const SHOWN_METRICS = 4;
const TYPE_ICONS = {
  PHOTO: ImageIcon,
  VIDEO: FilmIcon,
  DOCUMENT: FileTextIcon,
};

function decodeCursor(value: string) {
  const [time, id] = value.split("_");
  const date = new Date(time ?? "");
  if (!id || Number.isNaN(date.getTime())) return null;
  return { scheduledTime: date, id };
}

async function Content({ searchParams }: PageProps<"/app/publishing/sent">) {
  const { workspace } = await requireWorkspacePage();
  const before = (await searchParams).before;
  const cursor = typeof before === "string" ? decodeCursor(before) : null;

  const rows = await listSentDeliveries(workspace.id, {
    take: PAGE_SIZE + 1,
    before: cursor,
  });
  const page = rows.slice(0, PAGE_SIZE);
  const last = page.at(-1);

  const paths = page
    .map((r) => r.publishingPost.media[0]?.mediaAsset)
    .filter(
      (m) => m && BROWSER_IMAGE_TYPES.has(m.contentType as MediaContentType),
    )
    .map((m) => m!.storagePath);
  const urls = await (await sessionMediaStorage()).signedUrls(paths, 60 * 60);

  if (page.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing has been published yet.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Sent</TableHead>
            <TableHead>Profile</TableHead>
            <TableHead>Post</TableHead>
            <TableHead>Lifetime metrics</TableHead>
            <TableHead>Message</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {page.map((row) => {
            const network = row.profile.networkType;
            const post = row.publishingPost;
            const media = post.media[0]?.mediaAsset;
            const thumb = media ? urls.get(media.storagePath) : undefined;
            const Icon = media ? TYPE_ICONS[media.mediaType] : null;
            const text =
              post.networkTexts.find((t) => t.network === network)?.text ??
              post.text ??
              "";
            const message = row.publishedMessage;
            const snapshot = message?.lifetimeMetrics[0];
            const labels = new Map(
              (getMetricCatalog(network)?.postMetrics ?? []).map((m) => [
                m.key,
                m.label,
              ]),
            );
            const metrics = Object.entries(
              (snapshot?.metrics ?? {}) as Record<string, unknown>,
            )
              .filter(([, v]) => typeof v === "number")
              .slice(0, SHOWN_METRICS);
            return (
              <TableRow key={row.id}>
                <TableCell className="whitespace-nowrap">
                  {formatForUser(row.scheduledTime, workspace.timezone, "PP p")}
                </TableCell>
                <TableCell>
                  <span className="flex items-center gap-2">
                    <NetworkBadge network={network} />
                    {row.profile.name}
                  </span>
                </TableCell>
                <TableCell className="max-w-sm">
                  <span className="flex items-center gap-2">
                    {Icon ? (
                      <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded bg-muted">
                        {thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumb}
                            alt=""
                            className="size-full object-cover"
                          />
                        ) : (
                          <Icon
                            className="size-4 text-muted-foreground"
                            aria-hidden="true"
                          />
                        )}
                      </span>
                    ) : null}
                    <span className="line-clamp-2 text-sm whitespace-normal">
                      {text || "No text"}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="text-sm whitespace-normal">
                  {metrics.length === 0 ? (
                    <span className="text-muted-foreground">
                      No metrics yet
                    </span>
                  ) : (
                    <dl className="grid grid-cols-[auto_auto] gap-x-2">
                      {metrics.map(([key, value]) => (
                        <div key={key} className="contents">
                          <dt className="text-muted-foreground">
                            {labels.get(key) ?? key}
                          </dt>
                          <dd className="tabular-nums">
                            {(value as number).toLocaleString()}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </TableCell>
                <TableCell className="text-sm whitespace-nowrap">
                  {message ? (
                    <span className="flex flex-col gap-1">
                      {/* The message view arrives with the Inbox (Part 9). */}
                      <Link
                        href={`/app/inbox?message=${message.id}`}
                        className="underline"
                      >
                        Open message
                      </Link>
                      {message.permaLink ? (
                        <a
                          href={message.permaLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline"
                        >
                          View on {NETWORK_LABELS[network]}
                        </a>
                      ) : null}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <nav aria-label="Sent posts pages" className="flex gap-2">
        {cursor ? (
          <Link
            href="/app/publishing/sent"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Newest
          </Link>
        ) : null}
        {rows.length > PAGE_SIZE && last ? (
          <Link
            href={`/app/publishing/sent?before=${encodeURIComponent(`${last.scheduledTime.toISOString()}_${last.id}`)}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Older posts
          </Link>
        ) : null}
      </nav>
    </div>
  );
}

export default function SentPostsPage(
  props: PageProps<"/app/publishing/sent">,
) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Publishing"
        description="Plan, schedule and publish posts to your social profiles."
      />
      <PublishingTabs current="sent" />
      <Suspense fallback={<PublishingFallback />}>
        <Content {...props} />
      </Suspense>
    </div>
  );
}
