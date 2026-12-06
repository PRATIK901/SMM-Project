import "server-only";

import { notFound } from "next/navigation";
import { cache } from "react";

import { LISTENING_NETWORKS } from "@/lib/listening/fields";
import { readViewParams } from "@/lib/listening/view";
import { requireWorkspacePage } from "@/server/auth/responses";
import { findTopic } from "@/server/repositories/listening";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The topic, loaded once per request (the layout and the page share it). */
export const getTopic = cache((workspaceId: string, topicId: string) =>
  findTopic(workspaceId, topicId),
);

/** The search params as plain strings (first value of each). */
export function plain(raw: Record<string, string | string[] | undefined>) {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (v) out[key] = v;
  }
  return out;
}

/** The member's workspace, the topic (or 404) and the filters in the URL. */
export async function loadTopicScope(
  topicId: string,
  raw: Record<string, string | string[] | undefined>,
) {
  if (!UUID.test(topicId)) notFound();
  const ctx = await requireWorkspacePage();
  const topic = await getTopic(ctx.workspace.id, topicId);
  if (!topic) notFound();
  const themes = topic.themeGroups.flatMap((g) =>
    g.themes.map((t) => ({ id: t.id, name: `${g.name}: ${t.name}` })),
  );
  const timeZone = ctx.user.timezone ?? ctx.workspace.timezone;
  const params = plain(raw);
  const { view, error } = readViewParams(params, new Date(), timeZone);
  return {
    ctx,
    topic,
    themeNames: new Map(themes.map((t) => [t.id, t.name])),
    networks:
      topic.networks.length > 0 ? topic.networks : [...LISTENING_NETWORKS],
    params,
    view,
    error,
    timeZone,
  };
}
