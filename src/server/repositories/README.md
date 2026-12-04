# Repositories (server-only)

The only place that queries the database through Prisma (`getDb()` from
`src/server/db.ts`). Every function that touches tenant data takes the current
`workspaceId` and filters by it, and has a test proving it cannot read or write
another workspace's rows (CLAUDE.md, rule 5).
