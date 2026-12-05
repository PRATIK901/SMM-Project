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
