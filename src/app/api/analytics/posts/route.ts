import { parsePostAnalyticsRequest } from "@/lib/analytics/request";
import { analyticsRoute } from "@/server/analytics-api";
import { queryPostAnalytics } from "@/server/services/analytics/query";

/**
 * POST /api/analytics/posts — published posts with lifetime metrics, like
 * the doc's Post Analytics endpoint. Body: { filters:
 * ["customer_profile_id.eq(<id>, …)", "created_time.in(<start>..<end>)",
 * "internal.tags.id.eq(<tag id>, …)"?, "guid.eq(…)"? / "guid.neq(…)"?],
 * metrics: ["lifetime.<key>", …], fields? (default ["guid"]), sort?
 * (default ["created_time:desc"]), timezone? (for the filter dates),
 * page?, limit? (default 50) }. Responds { data, paging }.
 */
export async function POST(request: Request) {
  return analyticsRoute(request, (workspaceId, body) =>
    queryPostAnalytics(workspaceId, parsePostAnalyticsRequest(body)),
  );
}
