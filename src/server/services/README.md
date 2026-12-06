# Services (server-only)

Business logic used by Server Actions and Route Handlers. Services call
repositories for data access and providers for network access; they never use
Prisma directly. Every file starts with `import "server-only";`.

## Background jobs (`jobs/`)

- `schedule.ts` — `scheduleJobs(now)`: the tick's first step. Queues due
  publish jobs and the recurring jobs, fails interrupted deliveries,
  deletes old jobs.
- `runner.ts` — `runDueJobs()`: claims and runs batches within the time
  budget; backoff, max attempts, rate-limit waits.
- `handlers.ts` — one handler per job type; each calls the profile's
  provider through the registry.
- `rate-limit.ts` — `takeProviderTokens()`: the provider's token buckets.
- `system.ts` — `retryJob()` for Settings > System.

To add a job type: add it to the `JobType` enum (migration), give it a
payload schema, label and key in `src/lib/jobs/jobs.ts`, a handler in
`handlers.ts`, and queue it in `schedule.ts` (or wherever the work starts).

## Inbox (`inbox/`)

- `view.ts` — `listInbox()` (checks profiles belong to the group, decodes
  the cursor), `getInboxMessage()` (the detail pane, including what the
  user's role and the profile's provider allow), `listInboxCaseOptions()`.
- `actions.ts` — reply and like (through the profile's provider, then
  stored), tag, untag, complete, create case, add to case. Each writes a
  MessageAction and an audit entry per message in one transaction and
  bumps the messages' `updatedAt` for live updates.

## Cases (`cases/`)

- `core.ts` — building blocks used by the inbox, the case page and message
  sync: `createCase()` (anchor, history, queue round-robin),
  `addMessagesToCaseByUser()`, `linkSentReply()` (app replies join the case
  as SENT), `linkSyncedReplies()` (synced replies join as RECEIVED), and
  `touchCase()`, which applies the doc's time rules from
  `src/lib/cases/times.ts` to a locked case row.
- `manage.ts` — status / priority / type / queue changes, assignees, tags
  and internal comments. Each writes a history event and an audit entry in
  one transaction.
- `view.ts` — `listCasesPage()` (cursor paging), `getCaseDetail()` (one
  timeline of messages, comments and history), `getCaseOptions()`.

## Analytics (`analytics/`)

- `query.ts` — the doc-style query service behind `/api/analytics/*`:
  `queryProfileAnalytics()` (one row per profile per day) and
  `queryPostAnalytics()` (published posts, latest lifetime metrics, the
  doc's fields, sort and paging). Requests are parsed and limited by
  `src/lib/analytics/request.ts` (100 profiles, 1 year, page sizes 1000 /
  50, 10,000 results). Profile ids from another workspace are refused;
  premium metrics need a plan with `premiumAnalytics`.
- `reports.ts` — the Reports pages: `reportScope()` (profiles, period,
  previous period, premium flag), `profilePerformanceReport()`,
  `networkReport()`, `postPerformanceReport()` and
  `tagPerformanceReport()`. Calculated metrics come from
  `src/lib/metrics/formulas.ts`; premium metrics are dropped before any
  formula runs on plans without premium analytics.
