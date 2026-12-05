# Repositories (server-only)

The only place that queries the database through Prisma (`getDb()` from
`src/server/db.ts`). Every function that touches tenant data takes the current
`workspaceId` and filters by it, and has a test proving it cannot read or write
another workspace's rows (CLAUDE.md, rule 5).

| File                                                                  | Scope                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users.ts`                                                            | Global: User rows keyed by Supabase auth user id                                                                                                                                                                                                            |
| `memberships.ts`                                                      | `(workspaceId, userId)`; a user's own memberships for the switcher                                                                                                                                                                                          |
| `invitations.ts`                                                      | By `workspaceId`; the one global lookup is by token hash (the secret token is the scope)                                                                                                                                                                    |
| `workspaces.ts`                                                       | Creates a tenant; reads one workspace by id                                                                                                                                                                                                                 |
| `plans.ts`                                                            | Global reference data                                                                                                                                                                                                                                       |
| `subscriptions.ts`                                                    | By `workspaceId`                                                                                                                                                                                                                                            |
| `audit-logs.ts`                                                       | Writes entries; lists one workspace's log (never account-level rows)                                                                                                                                                                                        |
| `groups.ts`, `tags.ts`, `teams.ts`, `queues.ts`, `social-profiles.ts` | By `workspaceId`; updates and deletes use `updateMany`/`deleteMany` with the workspace in the filter, so another workspace's id matches nothing                                                                                                             |
| `messages.ts`, `metrics.ts`, `deliveries.ts`, `demo-data.ts`          | By `workspaceId`; inserted rows link through composite `(workspaceId, id)` foreign keys, so they can't point into another workspace                                                                                                                         |
| `inbox.ts`                                                            | By `workspaceId`: the inbox list (doc filters, keyset cursor), the detail pane, filter options, actions (tags, actions, touch), cases. A group filter matches only the workspace's own groups                                                               |
| `jobs.ts`                                                             | Settings > System functions by `workspaceId`. SYSTEM functions (marked in the file) for the tick only: queue, claim (`FOR UPDATE SKIP LOCKED`), finish, delete old jobs, list connected profiles and workspace ids; they return ids with their workspace id |
| `rate-limits.ts`                                                      | Token buckets keyed by provider/network/profile; no tenant data                                                                                                                                                                                             |
| `publishing.ts`                                                       | By `workspaceId` (posts, deliveries, calendar, sent posts, plan-limit lock). One global lookup: `findDueDeliveries` for the scheduler returns only ids with their workspace id                                                                              |
| `media.ts`                                                            | By `workspaceId`; storage objects are looked up only under the workspace's own `<workspaceId>/` folder                                                                                                                                                      |

Every function takes an optional `db` (a Prisma transaction) as its last
argument, so services can combine several calls in one transaction.
Cross-workspace tests: `tests/db/repositories.db.test.ts`,
`tests/db/settings.db.test.ts`, `tests/db/profiles.db.test.ts` and
`tests/db/media.db.test.ts` (which also checks the storage policies) and
`tests/db/publishing.db.test.ts` and `tests/db/jobs.db.test.ts`.
