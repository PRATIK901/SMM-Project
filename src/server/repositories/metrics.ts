import "server-only";

import type { DailyProfileMetrics, MetricValues } from "@/providers/types";

import { type Db, resolveDb } from "./db";

/** Daily profile metrics; a day already stored is replaced. */
export async function upsertProfileMetricsDaily(
  workspaceId: string,
  profileId: string,
  days: DailyProfileMetrics[],
  db?: Db,
) {
  if (days.length === 0) return;
  const client = resolveDb(db);
  const dates = days.map((d) => new Date(`${d.date}T00:00:00Z`));
  await client.profileMetricDaily.deleteMany({
    where: { workspaceId, profileId, date: { in: dates } },
  });
  await client.profileMetricDaily.createMany({
    data: days.map((d, i) => ({
      workspaceId,
      profileId,
      date: dates[i],
      metrics: d.metrics,
    })),
  });
}

/** One lifetime snapshot per message (messageId must be in the workspace). */
export async function addPostMetricSnapshots(
  workspaceId: string,
  snapshots: { messageId: string; metrics: MetricValues }[],
  capturedAt: Date,
  db?: Db,
) {
  if (snapshots.length === 0) return;
  await resolveDb(db).postMetricLifetime.createMany({
    data: snapshots.map((s) => ({
      workspaceId,
      messageId: s.messageId,
      metrics: s.metrics,
      capturedAt,
    })),
  });
}
