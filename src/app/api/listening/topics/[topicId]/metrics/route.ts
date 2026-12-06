import { parseListeningMetricsRequest } from "@/lib/listening/request";
import { listeningRoute } from "@/server/listening-api";
import { queryTopicMetrics } from "@/server/services/listening/query";

/**
 * POST /api/listening/topics/<topic id>/metrics — the topic's metrics,
 * like the doc's Topic Metrics endpoint. Body: { filters?, metrics (at
 * least one), dimensions?, sort?, timezone?, limit?,
 * scale_metrics_with_reposts? }. Responds { data: [{ dimensions, metrics }] }.
 */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/listening/topics/[topicId]/metrics">,
) {
  const { topicId } = await ctx.params;
  return listeningRoute(request, (workspaceId, body) =>
    queryTopicMetrics(workspaceId, topicId, parseListeningMetricsRequest(body)),
  );
}
