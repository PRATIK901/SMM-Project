import { inboxRoute, noStore } from "@/server/inbox-api";
import { listTopicsWithThemes } from "@/server/repositories/listening";

/**
 * GET /api/listening/topics — the workspace's topics in the doc's Customer
 * Topics shape: id, name, topic_type, description, group_id, theme_groups
 * (name, themes: id, name) and availability_time. Any member may read.
 */
export async function GET() {
  return inboxRoute(async (actor) => {
    const topics = await listTopicsWithThemes(actor.workspaceId);
    return Response.json(
      {
        data: topics.map((t) => ({
          id: t.id,
          name: t.name,
          topic_type: t.topicType,
          description: t.description ?? "",
          group_id: t.groupId,
          theme_groups: t.themeGroups.map((g) => ({
            name: g.name,
            themes: g.themes.map((th) => ({ id: th.id, name: th.name })),
          })),
          availability_time: t.availabilityTime?.toISOString() ?? null,
        })),
      },
      { headers: noStore },
    );
  });
}
