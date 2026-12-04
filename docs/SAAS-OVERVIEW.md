# Socialdesk — what is in the product

A living description of the SaaS as it exists **right now**. It is updated at
the end of every build part (see CLAUDE.md, rule 8). "Socialdesk" is a
placeholder name set in `src/config/brand.ts`.

_Last updated: Part 2 — database schema (2026-12-04)._

---

## 1. Product goal

A multi-tenant social media management platform for teams: publish and
schedule posts across networks, manage incoming messages, and report on
profile and post performance. It is standalone. It does not call any
third-party social media management API, and it uses the reference spec in
`docs/reference/` only for data-model and metric definitions.

## 2. Build progress

| Part | Scope                                                 | Status |
| ---- | ----------------------------------------------------- | ------ |
| 1    | Project setup: tooling, clients, structure, configs   | Done   |
| 2    | Database schema, migration, plan seed, metric catalog | Done   |

## 3. Features available to users

None yet. The app shows a placeholder home page with the brand name and logo.

## 4. Pages / routes

| Route | What it shows                                 |
| ----- | --------------------------------------------- |
| `/`   | Placeholder landing (app name, logo, tagline) |

## 5. Data model

Full details, ER summary and the list of app-only fields:
**`docs/DATA-MODEL.md`**. Schema: `prisma/schema.prisma`. Migration
`20261204120000_init` is applied to Supabase.

- **37 tables** in 10 areas: tenancy (users, workspaces, memberships),
  organisation (groups, teams, queues, tags), social profiles, media,
  publishing (posts, target profiles, ordered media, tags, deliveries),
  inbox (messages, actions, tags), cases (assignees, messages, tags,
  comments), analytics (daily profile metrics, lifetime post metrics),
  listening (topics, theme groups, themes, listening messages) and billing
  (plans, prices, subscriptions, billing profiles), plus an audit log.
- **Tenant isolation in the database:** every tenant table has a required
  `workspaceId`, and links between tenant tables are composite
  `(workspaceId, id)` foreign keys, so Postgres rejects cross-workspace links.
- **Row Level Security** is on for every table with no policies, so
  Supabase's Data API cannot reach the data with the publishable key. The app
  uses Prisma as `postgres`.
- **Checks:** scheduled times are on whole minutes; Facebook custom labels are
  limited to 25 × 255 characters; raw sentiment must be between −1 and 1.
- **Seed:** `npm run db:seed` creates the plans FREE, STARTER, PRO and AGENCY
  from `src/config/plans.ts`. **They are placeholders** (price 0, unlimited)
  until real values are set.
- **Metric catalog:** `src/lib/metrics/catalog.ts` holds 338 metric
  definitions plus calculated formulas for 9 networks, generated from the
  reference doc (`npm run metrics:generate`) and tested against it.
- No repositories yet: data access in `src/server/repositories/` starts in a
  later part.

## 6. Social network providers

None yet. Network access will go only through adapters in `src/providers/`.
The first one will be a **Demo** provider with fake data. Real networks will
be added only after their official API docs are supplied.

## 7. Technical building blocks in place

| Area             | What exists                                                         | Where                                        |
| ---------------- | ------------------------------------------------------------------- | -------------------------------------------- |
| Framework        | Next.js 16 App Router, TypeScript strict                            | `src/app`                                    |
| UI               | Tailwind CSS v4, shadcn/ui (Button installed)                       | `src/components/ui`                          |
| Branding         | App name, description, colours (light/dark), logo path              | `src/config/brand.ts`, `public/brand/`       |
| Auth / Supabase  | Browser, server and proxy clients; session refresh on every request | `src/lib/supabase/*`, `src/proxy.ts`         |
| Database         | Prisma 7 client via pooled connection; CLI via direct connection    | `src/server/db.ts`, `prisma7.config.ts`      |
| Schema / seed    | 37-table schema, init migration, plan seed                          | `prisma/`, `src/config/plans.ts`             |
| Metrics          | Per-network metric catalog generated from the reference doc         | `src/lib/metrics/catalog.ts`, `scripts/`     |
| Env validation   | Zod-validated public and server env                                 | `src/lib/env.ts`, `src/server/env.ts`        |
| Client data      | TanStack Query provider                                             | `src/components/providers/app-providers.tsx` |
| Dates            | UTC storage, display in user time zone, wall-clock input → UTC      | `src/lib/dates.ts`                           |
| Forms/validation | React Hook Form + Zod installed (no forms yet)                      | —                                            |
| Tests            | Vitest unit tests, Playwright smoke test, live-DB isolation tests   | `tests/unit`, `tests/e2e`, `tests/db`        |

## 8. Environment variables

| Variable                               | Used by            | Purpose                            |
| -------------------------------------- | ------------------ | ---------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | browser + server   | Supabase project URL               |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser + server   | Supabase publishable (client) key  |
| `DATABASE_URL`                         | app, seed, test:db | Pooled Postgres connection (6543)  |
| `DIRECT_URL`                           | Prisma CLI         | Direct Postgres connection (5432)  |
| `PLAYWRIGHT_PORT` (optional)           | e2e tests          | Port for the test dev server       |
| `PLAYWRIGHT_BASE_URL` (optional)       | e2e tests          | Test an already running deployment |

## 9. Reference specification summary

What `docs/reference/sprout-api-documentation.txt` defines (to be modelled in
later parts, without copying its branding):

- **Entities:** customer (→ our workspace), profile (a connected social
  account, with `network_type`, `name`, `native_name`, `native_id`, groups),
  group, tag (`LABEL` / `CAMPAIGN`, active/archived, group-scoped), user,
  team, case queue, listening topic (themes, theme groups).
- **Messages vs posts:** a message is anything published by or received by a
  profile; a post is a message published by an owned profile. A publishing
  post is scheduled for the future and fans out one item per profile per send
  time.
- **Post types:** per-network `post_type` values (e.g. `INSTAGRAM_MEDIA`,
  `FACEBOOK_POST`, `LINKEDIN_COMPANY_UPDATE`, `YOUTUBE_VIDEO`, `THREADS_POST`,
  `BLUESKY_POST`, …) plus unified `post_category` and `content_category`.
- **Metrics:** profile metrics by day (`impressions`, `reactions`,
  `net_follower_growth`, `lifetime_snapshot.followers_count`, …), post
  lifetime metrics (`lifetime.*`), and per-network calculated metrics
  (engagements, engagement rate per follower/impression/reach, click-through
  rate).
- **Filter syntax:** `field.op(values)` with `eq`, `neq`, `gt`, `gte`, `lt`,
  `lte`, `in` (with `..` inclusive and `...` exclusive ranges), `exists`, `match`.
- **Media rules:** supported MIME types, 50 MiB single upload, 5 MiB multipart
  chunks, 24-hour retention for unused uploads.
- **Cases:** type, priority, status, queue, assignees, tags, linked messages.
