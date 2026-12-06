import { parseListeningMessagesRequest } from "@/lib/listening/request";
import { listeningRoute } from "@/server/listening-api";
import { queryTopicMessages } from "@/server/services/listening/query";

/**
 * POST /api/listening/topics/<topic id>/messages — the topic's messages,
 * like the doc's Topic Messages endpoint. Body: { filters?, fields (at
 * least one), metrics?, sort? (default ["created_time:desc"]), timezone?,
 * page? (1-indexed), limit? (max 100, default 50),
 * scale_metrics_with_reposts? }. Responds { data, paging }.
 */
export async function POST(
  request: Request,
  ctx: RouteContext<"/api/listening/topics/[topicId]/messages">,
) {
  const { topicId } = await ctx.params;
  return listeningRoute(request, (workspaceId, body) =>
    queryTopicMessages(
      workspaceId,
      topicId,
      parseListeningMessagesRequest(body),
    ),
  );
}
