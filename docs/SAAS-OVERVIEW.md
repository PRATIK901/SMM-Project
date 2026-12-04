# Socialdesk — what is in the product

A living description of the SaaS as it exists **right now**. It is updated at
the end of every build part (see CLAUDE.md, rule 8). "Socialdesk" is a
placeholder name set in `src/config/brand.ts`.

_Last updated: Part 3 — authentication and onboarding (2026-12-04)._

---

## 1. Product goal

A multi-tenant social media management platform for teams: publish and
schedule posts across networks, manage incoming messages, and report on
profile and post performance. It is standalone. It does not call any
third-party social media management API, and it uses the reference spec in
`docs/reference/` only for data-model and metric definitions.

## 2. Build progress

| Part | Scope                                                  | Status |
| ---- | ------------------------------------------------------ | ------ |
| 1    | Project setup: tooling, clients, structure, configs    | Done   |
| 2    | Database schema, migration, plan seed, metric catalog  | Done   |
| 3    | Authentication, onboarding, workspaces, access control | Done   |

## 3. Features available to users

**Accounts (Supabase Auth)**

- Sign up with name, email and password, or with Google.
  - If Supabase returns a session (email confirmation **off**), the user goes
    straight to onboarding.
  - If it doesn't (confirmation **on**), a "Check your email" screen appears;
    the emailed link signs them in via `/auth/callback`. Nothing is hard-coded:
    the app follows what Supabase returns.
- Log in with email and password, or with Google. Wrong credentials and
  validation errors appear inline, linked to the field for screen readers.
- Forgot password → email link → `/reset-password` to set a new one.
- Log out (header button).
- Password rule: at least 8 characters (Supabase's recommended minimum; set
  the same in the Supabase dashboard).

**Onboarding and workspaces**

- On first login, our `User` row is created from the Supabase user (name,
  email).
- A user with no workspace is sent to `/onboarding`: workspace name plus time
  zone (defaults to the browser's). Creating it:
  - makes them **OWNER**;
  - starts a **14-day TRIALING** subscription on the default plan (`FREE`,
    from `src/config/plans.ts`);
  - writes `workspace.created` to the audit log.
- Users can create more workspaces ("+" next to the workspace name, or "New
  workspace" in the switcher).
- **Workspace switcher** in the header when a user belongs to more than one
  workspace. The choice is kept in an httpOnly cookie (`current_workspace`),
  and membership is re-checked on the server on every request.
- Invitations (joining someone else's workspace) come in Part 4.

**Dashboard (`/app`)**: welcome message, current workspace and role, plan,
trial status and trial end date (in the workspace's time zone).

**Audit log:** `auth.sign_up` and `auth.sign_in` (account events, no
workspace) and `workspace.created` (in that workspace). There is no screen for
it yet.

## 4. Pages / routes

| Route              | Access         | What it shows                                                    |
| ------------------ | -------------- | ---------------------------------------------------------------- |
| `/`                | public         | Landing (app name, tagline, "Get started" and "Log in")          |
| `/signup`          | signed out     | Sign-up form + Google; "Check your email" state                  |
| `/login`           | signed out     | Log-in form + Google; honours `?next=` return URL                |
| `/forgot-password` | public         | Request a password-reset email                                   |
| `/reset-password`  | via email link | Set a new password (needs the recovery session from the link)    |
| `/auth/callback`   | route handler  | Finishes Google sign-in and email links (`code` or `token_hash`) |
| `/onboarding`      | signed in      | Create a workspace (`?new=1` to create another)                  |
| `/app`             | member         | Dashboard; header with workspace switcher and log-out            |

Signed-out visitors to `/app/**` or `/onboarding` are redirected to
`/login?next=<original URL>` by the proxy. Signed-in visitors to `/login` or
`/signup` go to the app.

## 5. Data model

Full details, ER summary and the list of app-only fields:
**`docs/DATA-MODEL.md`**. Schema: `prisma/schema.prisma`. Migration
`20261204120000_init` and `20261204200000_audit_log_account_events` are
applied to Supabase.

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
- **Audit log:** `workspaceId` is nullable only for account-level events
  (sign-up, sign-in). Workspace audit queries always filter by workspace.
- **Repositories** (`src/server/repositories/`): users, memberships,
  workspaces, plans, subscriptions, audit logs. Workspace data is always read
  by `workspaceId`; live-database tests prove one workspace's user cannot read
  another's data.

## 6. Social network providers

None yet. Network access will go only through adapters in `src/providers/`.
The first one will be a **Demo** provider with fake data. Real networks will
be added only after their official API docs are supplied.

## 7. Access control (how to protect new code)

| Layer                             | What it does                                                                                                                                                      | Where                                       |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Proxy                             | Refreshes the Supabase session; optimistic redirect of signed-out users from `/app` and `/onboarding`                                                             | `src/proxy.ts`, `src/lib/supabase/proxy.ts` |
| `getAuthIdentity()`               | The verified Supabase user via `getClaims()` (never `getSession()`)                                                                                               | `src/server/auth/session.ts`                |
| `requireUser()`                   | Our `User` row (created on first login), or `AccessError("UNAUTHENTICATED")`                                                                                      | `src/server/auth/access.ts`                 |
| `requireWorkspaceMember(minRole)` | Current workspace (cookie, verified against memberships) and role check. Throws `AccessError`: `UNAUTHENTICATED` (401), `NO_WORKSPACE` (403) or `FORBIDDEN` (403) | `src/server/auth/access.ts`                 |
| `requireWorkspacePage()`          | For pages: same, but redirects to `/login` or `/onboarding`                                                                                                       | `src/server/auth/responses.ts`              |
| `accessErrorResponse()`           | For Route Handlers: turns an `AccessError` into a JSON 401/403                                                                                                    | `src/server/auth/responses.ts`              |
| Roles                             | OWNER > ADMIN > MEMBER > VIEWER; `hasRole(role, minRole)`                                                                                                         | `src/lib/auth/roles.ts`                     |

**Rule:** every workspace-scoped Server Action and Route Handler starts with
`requireWorkspaceMember(minRole)`. There are two documented exceptions:

- Creating a workspace uses `requireUser()`, since the user may have no
  workspace yet.
- Switching workspace uses `requireUser()` plus a membership check on the
  target workspace.

The auth actions themselves (log in, sign up, password reset) run before
there is a user.

## 8. Technical building blocks in place

| Area             | What exists                                                                                                                                                     | Where                                                                           |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Framework        | Next.js 16 App Router, TypeScript strict                                                                                                                        | `src/app`                                                                       |
| UI               | Tailwind CSS v4, shadcn/ui (button, input, label, card, field, alert, dropdown-menu, separator, native-select)                                                  | `src/components/ui`                                                             |
| Branding         | App name, description, colours (light/dark), logo path                                                                                                          | `src/config/brand.ts`, `public/brand/`                                          |
| Auth / Supabase  | Browser, server and proxy clients; session refresh + route protection; auth Server Actions; callback route                                                      | `src/lib/supabase/*`, `src/proxy.ts`, `src/app/(auth)`, `src/app/auth/callback` |
| Database         | Prisma 7 client via pooled connection; CLI via direct connection                                                                                                | `src/server/db.ts`, `prisma7.config.ts`                                         |
| Schema / seed    | 37-table schema, init migration, plan seed                                                                                                                      | `prisma/`, `src/config/plans.ts`                                                |
| Metrics          | Per-network metric catalog generated from the reference doc                                                                                                     | `src/lib/metrics/catalog.ts`, `scripts/`                                        |
| Env validation   | Zod-validated public and server env                                                                                                                             | `src/lib/env.ts`, `src/server/env.ts`                                           |
| Client data      | TanStack Query provider                                                                                                                                         | `src/components/providers/app-providers.tsx`                                    |
| Dates            | UTC storage, display in user time zone, wall-clock input → UTC                                                                                                  | `src/lib/dates.ts`                                                              |
| Forms/validation | React Hook Form + Zod; the same schema validates on the client and in the Server Action                                                                         | `src/lib/auth/schemas.ts`, `src/components/forms`                               |
| Tests            | Vitest unit tests; Playwright smoke + auth tests (sign-up, log-in, log-out, redirect, switcher, audit log; test accounts auto-deleted); live-DB isolation tests | `tests/unit`, `tests/e2e`, `tests/db`                                           |

## 9. Environment variables

Part 3 adds no required variables. The Supabase dashboard settings auth needs
(redirect URLs, Google provider, password length) are in `README.md`, step 4.

| Variable                               | Used by            | Purpose                                                    |
| -------------------------------------- | ------------------ | ---------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | browser + server   | Supabase project URL                                       |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser + server   | Supabase publishable (client) key                          |
| `DATABASE_URL`                         | app, seed, test:db | Pooled Postgres connection (6543)                          |
| `DIRECT_URL`                           | Prisma CLI         | Direct Postgres connection (5432)                          |
| `PLAYWRIGHT_PORT` (optional)           | e2e tests          | Port for the test dev server                               |
| `PLAYWRIGHT_BASE_URL` (optional)       | e2e tests          | Test an already running deployment                         |
| `E2E_EMAIL_DOMAIN` (optional)          | e2e tests          | Domain for throwaway test accounts (default `example.com`) |

## 10. Reference specification summary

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
