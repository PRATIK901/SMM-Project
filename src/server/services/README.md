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
