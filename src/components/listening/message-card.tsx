import { ExternalLinkIcon } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { formatForUser } from "@/lib/dates";
import {
  LISTENING_MESSAGE_FIELD_KEYS,
  LISTENING_NETWORK_LABELS,
  TOPIC_METRIC_LABELS,
  type TopicMetric,
} from "@/lib/listening/fields";
import { formatMetricValue } from "@/lib/metrics/formulas";
import type { StoredListeningMessage } from "@/server/repositories/listening";
import { messageField, messageMetric } from "@/server/services/listening/query";

const SENTIMENT_STYLE: Record<string, string> = {
  POSITIVE: "border-primary/40",
  NEGATIVE: "border-destructive/50 text-destructive",
  NEUTRAL: "",
  UNCLASSIFIED: "text-muted-foreground",
};

const CARD_METRICS: TopicMetric[] = [
  "likes",
  "replies",
  "shares_count",
  "quote_count",
  "reshare_count",
  "repost_count",
  "engagements",
  "impressions",
];

function initials(name: string | null) {
  return (
    (name ?? "")
      .split(/\s+/)
      .map((w) => w[0] ?? "")
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?"
  );
}

function show(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (Array.isArray(value)) {
    if (value.length === 0) return "—";
    return value
      .map((v) => (typeof v === "object" ? JSON.stringify(v) : String(v)))
      .join(", ");
  }
  return String(value);
}

/** One listening message with the doc's Listening Message Fields. */
export function ListeningMessageCard({
  message: m,
  timeZone,
  themeNames,
}: {
  message: StoredListeningMessage;
  timeZone: string;
  themeNames: Map<string, string>;
}) {
  const media = Array.isArray(m.visualMedia)
    ? (m.visualMedia as { media_url?: string; media_type?: string }[])
    : [];
  return (
    <article
      aria-label={`Message from ${m.fromName ?? m.sourceName ?? "an unknown author"}`}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <header className="flex flex-wrap items-start gap-3">
        <Avatar>
          {m.fromProfilePicture ? (
            <AvatarImage src={m.fromProfilePicture} alt="" />
          ) : null}
          <AvatarFallback>
            {initials(m.fromName ?? m.sourceName)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {m.fromName ?? m.sourceName ?? "Unknown author"}
            {m.fromScreenName ? (
              <span className="ml-1 font-normal text-muted-foreground">
                @{m.fromScreenName}
              </span>
            ) : null}
          </p>
          <p className="text-xs text-muted-foreground">
            {LISTENING_NETWORK_LABELS[m.network]} ·{" "}
            <time dateTime={m.createdTime.toISOString()}>
              {formatForUser(m.createdTime, timeZone, "PP p")}
            </time>
            {m.fromFollowersCount !== null
              ? ` · ${formatMetricValue(m.fromFollowersCount)} followers`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {m.profile ? (
            <Badge variant="secondary">Your profile: {m.profile.name}</Badge>
          ) : (
            <Badge variant="outline">Public</Badge>
          )}
          {m.sentiment ? (
            <Badge variant="outline" className={SENTIMENT_STYLE[m.sentiment]}>
              {m.sentiment.toLowerCase()}
              {m.sentimentRaw !== null ? ` ${m.sentimentRaw.toFixed(2)}` : ""}
            </Badge>
          ) : null}
          {m.distributionType ? (
            <Badge variant="outline">{m.distributionType.toLowerCase()}</Badge>
          ) : null}
          {m.explicitLabel ? (
            <Badge variant="destructive">explicit</Badge>
          ) : null}
        </div>
      </header>

      {m.title ? <p className="font-medium">{m.title}</p> : null}
      {m.text ? (
        <p className="text-sm whitespace-pre-wrap">{m.text}</p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {m.sourceName ? `${m.sourceName}. ` : ""}This network doesn&apos;t
          share the message text; it matched on keywords:{" "}
          {m.keywords.join(", ") || "—"}.
        </p>
      )}

      {media.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Media">
          {media.map((item, i) =>
            item.media_url ? (
              <li key={i}>
                {/* eslint-disable-next-line @next/next/no-img-element -- generated demo media and network URLs of unknown size */}
                <img
                  src={item.media_url}
                  alt={`${item.media_type?.toLowerCase() ?? "media"} ${i + 1}`}
                  className="h-20 w-32 rounded-md border object-cover"
                  loading="lazy"
                />
              </li>
            ) : null,
          )}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-1 text-xs">
        {m.hashtags.map((h) => (
          <Badge key={h} variant="secondary">
            #{h}
          </Badge>
        ))}
        {m.themes.map((t) => (
          <Badge key={t.themeId} variant="outline">
            Theme: {themeNames.get(t.themeId) ?? "removed"}
          </Badge>
        ))}
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
        {CARD_METRICS.filter((k) => messageMetric(m, k) !== null).map((k) => (
          <div key={k} className="flex justify-between gap-2">
            <dt className="text-muted-foreground">{TOPIC_METRIC_LABELS[k]}</dt>
            <dd className="tabular-nums">
              {formatMetricValue(messageMetric(m, k))}
            </dd>
          </div>
        ))}
      </dl>

      <footer className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        {[m.language, m.locationCity, m.locationProvince, m.locationCountry]
          .filter(Boolean)
          .join(" · ")}
        {m.permaLink ? (
          <a
            href={m.permaLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 underline underline-offset-2"
          >
            Open on {LISTENING_NETWORK_LABELS[m.network]}
            <ExternalLinkIcon aria-hidden className="size-3" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
      </footer>

      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground">
          All fields
        </summary>
        <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[12rem_1fr]">
          {LISTENING_MESSAGE_FIELD_KEYS.map((field) => (
            <div key={field} className="contents">
              <dt className="font-mono text-muted-foreground">{field}</dt>
              <dd className="break-all">{show(messageField(m, field))}</dd>
            </div>
          ))}
        </dl>
      </details>
    </article>
  );
}
