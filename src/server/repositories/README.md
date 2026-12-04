# Repositories (server-only)

The only place that queries the database through Prisma (`getDb()` from
`src/server/db.ts`). Every function that touches tenant data takes the current
`workspaceId` and filters by it, and has a test proving it cannot read or write
another workspace's rows (CLAUDE.md, rule 5).

| File               | Scope                                                                |
| ------------------ | -------------------------------------------------------------------- |
| `users.ts`         | Global: User rows keyed by Supabase auth user id                     |
| `memberships.ts`   | `(workspaceId, userId)`; a user's own memberships for the switcher   |
| `workspaces.ts`    | Creates a tenant; reads one workspace by id                          |
| `plans.ts`         | Global reference data                                                |
| `subscriptions.ts` | By `workspaceId`                                                     |
| `audit-logs.ts`    | Writes entries; lists one workspace's log (never account-level rows) |

Every function takes an optional `db` (a Prisma transaction) as its last
argument, so services can combine several calls in one transaction.
Cross-workspace tests: `tests/db/repositories.db.test.ts`.
