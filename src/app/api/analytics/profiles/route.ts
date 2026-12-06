import { parseProfileAnalyticsRequest } from "@/lib/analytics/request";
import { analyticsRoute } from "@/server/analytics-api";
import { queryProfileAnalytics } from "@/server/services/analytics/query";

/**
 * POST /api/analytics/profiles — daily profile metrics, like the doc's
 * Owned Profile Analytics endpoint. Body: { filters:
 * ["customer_profile_id.eq(<id>, …)", "reporting_period.in(<date>..<date>)"],
 * metrics: [<metric key>, …], page?, limit? (default 1000) }. At most 100
 * profiles and a 1-year period. Dates are as each network reports them.
 * Responds { data: [{ dimensions, metrics }], paging }.
 */
export async function POST(request: Request) {
  return analyticsRoute(request, (workspaceId, body) =>
    queryProfileAnalytics(workspaceId, parseProfileAnalyticsRequest(body)),
  );
}
