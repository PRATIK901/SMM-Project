/**
 * Topic builder rules, safe for client and server: the form schema, and how
 * a topic's query and keyword themes match a message.
 *
 * The doc defines a Topic's metadata (name, topic_type, description,
 * group_id, theme_groups with themes) but no query format. The query
 * (keywords to include with any / all, words to exclude, networks) and
 * keyword-based themes are this app's own, as the build prompt asks.
 *
 * Matching is case-insensitive on whole words or phrases: "cold brew"
 * matches "Cold brew season" but "brew" doesn't match "brewery".
 */
import { z } from "zod";

import type {
  ListeningKeywordMode,
  ListeningNetwork,
} from "@/generated/prisma/enums";

import { LISTENING_NETWORKS } from "./fields";

export const TOPIC_LIMITS = {
  name: 100,
  topicType: 50,
  description: 500,
  terms: 50,
  term: 100,
  themeGroups: 20,
  themesPerGroup: 50,
} as const;

/** Splits "a, b\nc" into trimmed, de-duplicated terms. */
export function splitTerms(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[\n,]/)) {
    const term = raw.trim().replace(/\s+/g, " ");
    if (term && !seen.has(term.toLowerCase())) {
      seen.add(term.toLowerCase());
      out.push(term);
    }
  }
  return out;
}

const term = z
  .string()
  .trim()
  .min(1)
  .max(
    TOPIC_LIMITS.term,
    `Keep each term under ${TOPIC_LIMITS.term} characters.`,
  );

const terms = (label: string) =>
  z
    .array(term)
    .max(TOPIC_LIMITS.terms, `At most ${TOPIC_LIMITS.terms} ${label}.`);

export const themeSchema = z.object({
  /** Existing theme id (kept so messages keep their theme), or absent. */
  id: z.uuid().optional(),
  name: z.string().trim().min(1, "Name the theme.").max(TOPIC_LIMITS.name),
  keywords: terms("keywords").min(1, "Add at least one keyword."),
});

export const themeGroupSchema = z.object({
  id: z.uuid().optional(),
  name: z
    .string()
    .trim()
    .min(1, "Name the theme group.")
    .max(TOPIC_LIMITS.name),
  themes: z
    .array(themeSchema)
    .min(1, "Add at least one theme.")
    .max(TOPIC_LIMITS.themesPerGroup),
});

export const topicSchema = z.object({
  name: z.string().trim().min(1, "Name the topic.").max(TOPIC_LIMITS.name),
  /** Doc: topic_type, e.g. BRAND_HEALTH; the doc gives no closed list. */
  topicType: z
    .string()
    .trim()
    .min(1, "Choose a topic type.")
    .max(TOPIC_LIMITS.topicType)
    .regex(
      /^[A-Z][A-Z0-9_]*$/,
      "Use capitals, digits and _ (e.g. BRAND_HEALTH).",
    ),
  description: z.string().trim().max(TOPIC_LIMITS.description),
  groupId: z.uuid("Choose a group."),
  keywords: terms("keywords").min(1, "Add at least one keyword."),
  keywordMode: z.enum(["ANY", "ALL"]),
  excludeTerms: terms("words to exclude"),
  networks: z
    .array(z.enum(LISTENING_NETWORKS))
    .min(1, "Choose at least one network."),
  themeGroups: z.array(themeGroupSchema).max(TOPIC_LIMITS.themeGroups),
});

export type TopicInput = z.infer<typeof topicSchema>;

export const updateTopicSchema = topicSchema.extend({ id: z.uuid() });
export const topicIdSchema = z.object({ id: z.uuid() });

/** Escapes text for a JavaScript regular expression. */
function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const cache = new Map<string, RegExp>();

/** A whole-word, case-insensitive pattern for a term or phrase. */
function termPattern(t: string): RegExp {
  const key = t.toLowerCase();
  let pattern = cache.get(key);
  if (!pattern) {
    const body = escapeRegExp(t.trim()).replace(/\s+/g, "\\s+");
    pattern = new RegExp(
      `(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])`,
      "iu",
    );
    if (cache.size > 2000) cache.clear();
    cache.set(key, pattern);
  }
  return pattern;
}

export function containsTerm(text: string, t: string): boolean {
  return t.trim() !== "" && termPattern(t).test(text);
}

/**
 * The text a topic's keywords and themes are matched against: title, text,
 * hashtags, and the message's `keywords` and `related_words` (the doc lists
 * no text or title for Web and Tumblr, only keywords).
 */
export function searchableText(message: {
  text?: string | null;
  title?: string | null;
  hashtags?: readonly string[] | null;
  keywords?: readonly string[] | null;
  relatedWords?: readonly string[] | null;
}): string {
  return [
    message.title ?? "",
    message.text ?? "",
    ...(message.hashtags ?? []).map((h) => `#${h}`),
    ...(message.keywords ?? []),
    ...(message.relatedWords ?? []),
  ].join("\n");
}

export interface TopicQuery {
  keywords: readonly string[];
  keywordMode: ListeningKeywordMode;
  excludeTerms: readonly string[];
  networks: readonly ListeningNetwork[];
}

/**
 * Whether a public message belongs to the topic: on one of its networks
 * (none chosen = all), with any / all of its keywords, and none of the
 * words to exclude.
 */
export function matchesTopicQuery(
  query: TopicQuery,
  message: { network: ListeningNetwork; text: string },
): boolean {
  if (query.networks.length > 0 && !query.networks.includes(message.network))
    return false;
  const has = (t: string) => containsTerm(message.text, t);
  const included =
    query.keywords.length > 0 &&
    (query.keywordMode === "ALL"
      ? query.keywords.every(has)
      : query.keywords.some(has));
  return included && !query.excludeTerms.some(has);
}

/** Ids of the themes whose keywords the text contains. */
export function themeIdsFor(
  themes: readonly { id: string; keywords: readonly string[] }[],
  text: string,
): string[] {
  return themes
    .filter((theme) => theme.keywords.some((k) => containsTerm(text, k)))
    .map((theme) => theme.id);
}
