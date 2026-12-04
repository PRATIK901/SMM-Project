# Socialdesk — what is in the product

A living description of the SaaS as it exists **right now**. It is updated at
the end of every build part (see CLAUDE.md, rule 8). "Socialdesk" is a
placeholder name set in `src/config/brand.ts`.

_Last updated: Part 4 — app shell and workspace administration (2026-12-05)._

---

## 1. Product goal

A multi-tenant social media management platform for teams: publish and
schedule posts across networks, manage incoming messages, and report on
profile and post performance. It is standalone. It does not call any
third-party social media management API, and it uses the reference spec in
`docs/reference/` only for data-model and metric definitions.

## 2. Build progress

| Part | Scope                                                                                                       | Status |
| ---- | ----------------------------------------------------------------------------------------------------------- | ------ |
| 1    | Project setup: tooling, clients, structure, configs                                                         | Done   |
| 2    | Database schema, migration, plan seed, metric catalog                                                       | Done   |
| 3    | Authentication, onboarding, workspaces, access control                                                      | Done   |
| 4    | App shell, settings (general, users, groups, tags, teams, queues), invitations, permissions, audit log page | Done   |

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
- **Invitations:** see Users settings below. Invited people skip onboarding:
  the link brings them back to the invitation after sign-up or log-in.

**App shell (everything under `/app`)**

- **Left sidebar:** Home, Publishing, Inbox, Cases, Reports, Listening, Media,
  Settings. Settings is shown only to admins and owners.
  - On desktop it collapses to icons (toggle button, or click the edge); the
    state is remembered in the `sidebar_state` cookie.
  - On mobile it is a slide-in sheet, opened from the top bar.
- **Top bar:** sidebar toggle, workspace switcher, search (placeholder,
  disabled), notifications (placeholder: "No notifications"), account menu.
- **Account menu:** name, email, role, theme (Light / Dark / System) and Log
  out.
- **Theme:** light and dark mode via `next-themes` (class on `<html>`), using
  the light/dark palettes in `src/config/brand.ts`.
- Publishing, Inbox, Cases, Reports, Listening and Media are "Coming soon"
  placeholders.

**Dashboard (`/app`)**: welcome message, current workspace and role, plan,
trial status and trial end date (in the workspace's time zone).

**Settings (`/app/settings/*`, admins and owners; checked on the server)**

- **General:** workspace name and time zone.
- **Users:**
  - Lists members (name, email, role, joined date).
  - Change a member's role, or remove them (which also removes them from
    teams). A member can leave a workspace themselves.
  - **Invite by email with a role.** The invitation gets a random token,
    stored only as a SHA-256 hash, and expires after **7 days**. The link is
    shown once in a dialog to copy; "New link" issues a fresh one, and
    "Revoke" cancels it. Inviting the same email again replaces the old link.
  - **No email is sent yet:** `sendEmail()` in `src/server/email/send-email.ts`
    is a stub (marked `TODO(email)`) that returns "not sent", so the UI says
    to copy the link.
  - **Accepting** (`/invite/<token>`):
    - Signed out: Sign up / Log in buttons that come back to the invitation.
    - Signed in with a different email: "Wrong account", with a button to log
      out and switch.
    - Signed in with the invited email: "Join <workspace>". This adds the
      membership with the invited role, makes the workspace current and opens
      the app.
    - Links work once; expired, revoked or used links say so.
  - **Owner rules:**
    - Only an owner can invite, promote or demote an owner, or remove one.
    - A workspace always keeps at least one owner. This check locks the
      owner rows, so two simultaneous changes can't remove the last owner.
- **Groups:** create, rename, delete, and choose which social profiles are in
  a group. The profile list is empty until profiles can be connected (Part 5).
  - Deleting a group that still has posts, listening topics or cases is
    refused, with a message saying what is in it.
  - Deleting an empty group removes its profile and tag links.
- **Tags** (as the reference doc's tags):
  - Each tag has text, a type (Label or Campaign), and is available in any
    group or in chosen groups. With "any group" off, at least one group is
    required.
  - **Archive** sets `active = false`: the tag stays on existing items.
    **Restore** reverses it.
  - **Delete** is permanent and removes the tag from every post, message and
    case.
- **Teams:** create, edit and delete, with name, description and members.
  Only workspace members can be added.
- **Queues:** create, edit and delete, with name, description and linked teams
  (the doc's `associated_teams`). A queue that still has cases can't be
  deleted.
- **Audit log (owners only):** every change, newest first, 50 per page, with
  who, what and details. Times are in the workspace's time zone.

**Audit log entries:**

- Account events, with no workspace: `auth.sign_up`, `auth.sign_in`.
- Workspace: `workspace.created`, `workspace.updated`.
- Invitations: `invitation.created`, `invitation.renewed`,
  `invitation.revoked`, `invitation.accepted`.
- Members: `member.role_changed`, `member.removed`, `member.left`.
- Groups: `group.created`, `group.renamed`, `group.deleted`,
  `group.profiles_updated`.
- Tags: `tag.created`, `tag.updated`, `tag.archived`, `tag.restored`,
  `tag.deleted`.
- Teams: `team.created`, `team.updated`, `team.members_updated`,
  `team.deleted`.
- Queues: `queue.created`, `queue.updated`, `queue.deleted`.

Labels for all of these are in `src/lib/audit/actions.ts`. Each change and its
audit entry are written in the same database transaction.

**Roles** (single source: `src/lib/auth/permissions.ts`):

| Permission                                      | Viewer | Member | Admin | Owner |
| ----------------------------------------------- | :----: | :----: | :---: | :---: |
| View the workspace                              |   ✓    |   ✓    |   ✓   |   ✓   |
| Publishing, inbox, cases                        |        |   ✓    |   ✓   |   ✓   |
| Settings (general, groups, tags, teams, queues) |        |        |   ✓   |   ✓   |
| Users (invite, change role, remove)             |        |        |   ✓   |   ✓   |
| Billing, delete workspace, audit log            |        |        |       |   ✓   |

Only an owner can grant OWNER, or act on an owner.

## 4. Pages / routes

| Route                                                                                         | Access         | What it shows                                                                           |
| --------------------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------------------------- |
| `/`                                                                                           | public         | Landing (app name, tagline, "Get started" and "Log in")                                 |
| `/signup`                                                                                     | signed out     | Sign-up form + Google; "Check your email" state; honours `?next=` (used by invitations) |
| `/login`                                                                                      | signed out     | Log-in form + Google; honours `?next=` return URL                                       |
| `/forgot-password`                                                                            | public         | Request a password-reset email                                                          |
| `/reset-password`                                                                             | via email link | Set a new password (needs the recovery session from the link)                           |
| `/auth/callback`                                                                              | route handler  | Finishes Google sign-in and email links (`code` or `token_hash`)                        |
| `/onboarding`                                                                                 | signed in      | Create a workspace (`?new=1` to create another)                                         |
| `/invite/[token]`                                                                             | public         | Accept an invitation (see Users settings)                                               |
| `/app`                                                                                        | member         | Dashboard                                                                               |
| `/app/publishing`, `/app/inbox`, `/app/cases`, `/app/reports`, `/app/listening`, `/app/media` | member         | "Coming soon" placeholders                                                              |
| `/app/settings`                                                                               | —              | Redirects to `/app/settings/general` (`next.config.ts`)                                 |
| `/app/settings/general`                                                                       | admin, owner   | Workspace name and time zone                                                            |
| `/app/settings/users`                                                                         | admin, owner   | Members, invitations                                                                    |
| `/app/settings/groups`                                                                        | admin, owner   | Groups and their profiles                                                               |
| `/app/settings/tags`                                                                          | admin, owner   | Tags                                                                                    |
| `/app/settings/teams`                                                                         | admin, owner   | Teams and their members                                                                 |
| `/app/settings/queues`                                                                        | admin, owner   | Queues and their teams                                                                  |
| `/app/settings/audit-log`                                                                     | owner          | Audit log (`?before=` pages back)                                                       |

Settings pages check the permission on the server and show a "You don't have
access" notice to other roles; the data is not loaded for them.

Signed-out visitors to `/app/**` or `/onboarding` are redirected to
`/login?next=<original URL>` by the proxy. Signed-in visitors to `/login` or
`/signup` go to the app.

## 5. Data model

Full details, ER summary and the list of app-only fields:
**`docs/DATA-MODEL.md`**. Schema: `prisma/schema.prisma`. Migration
`20261204120000_init`, `20261204200000_audit_log_account_events` and
`20261205090000_invitations_team_members` are applied to Supabase.

- **39 tables** in 10 areas: tenancy (users, workspaces, memberships,
  invitations),
  organisation (groups, teams, team members, queues, tags), social profiles, media,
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
- **Invitations** store a token hash, never the token. **Team members** point
  at the member's workspace membership (composite key), so only members can
  be on a team, and removing a member removes them from every team.
- **Repositories** (`src/server/repositories/`): users, memberships,
  invitations, workspaces, plans, subscriptions, audit logs, groups, tags,
  teams, queues, social profiles.
  - Every query filters by `workspaceId`, and updates and deletes are
    `updateMany`/`deleteMany` scoped to the workspace, so an id from another
    workspace matches nothing.
  - The one global lookup is an invitation by token hash: the secret token is
    the scope.
  - Live-database tests prove no read, edit, delete or link can cross
    workspaces.

## 6. Social network providers

None yet. Network access will go only through adapters in `src/providers/`.
The first one will be a **Demo** provider with fake data. Real networks will
be added only after their official API docs are supplied.

## 7. Access control (how to protect new code)

| Layer                                            | What it does                                                                                                                                                      | Where                                       |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Proxy                                            | Refreshes the Supabase session; optimistic redirect of signed-out users from `/app` and `/onboarding`                                                             | `src/proxy.ts`, `src/lib/supabase/proxy.ts` |
| `getAuthIdentity()`                              | The verified Supabase user via `getClaims()` (never `getSession()`)                                                                                               | `src/server/auth/session.ts`                |
| `requireUser()`                                  | Our `User` row (created on first login), or `AccessError("UNAUTHENTICATED")`                                                                                      | `src/server/auth/access.ts`                 |
| `requireWorkspaceMember(minRole)`                | Current workspace (cookie, verified against memberships) and role check. Throws `AccessError`: `UNAUTHENTICATED` (401), `NO_WORKSPACE` (403) or `FORBIDDEN` (403) | `src/server/auth/access.ts`                 |
| `requireWorkspacePage()`                         | For pages: same, but redirects to `/login` or `/onboarding`                                                                                                       | `src/server/auth/responses.ts`              |
| Permissions                                      | The role rules: `can(role, permission)`, `assignableRoles`, `canManageMember`                                                                                     | `src/lib/auth/permissions.ts`               |
| `requirePermission(permission)`                  | `requireWorkspaceMember` plus `can()`; throws `FORBIDDEN`                                                                                                         | `src/server/auth/permissions.ts`            |
| `workspaceAction(permission, schema, input, fn)` | The standard Server Action: checks the permission, validates with the form's Zod schema, runs `fn`, turns `UserError` into a form error, then calls `refresh()`   | `src/server/actions.ts`                     |
| `requirePagePermission(permission)`              | For pages: context plus `allowed`; the page shows `NoAccess` when false                                                                                           | `src/server/auth/responses.ts`              |
| `accessErrorResponse()`                          | For Route Handlers: turns an `AccessError` into a JSON 401/403                                                                                                    | `src/server/auth/responses.ts`              |
| Roles                                            | OWNER > ADMIN > MEMBER > VIEWER; `hasRole(role, minRole)`                                                                                                         | `src/lib/auth/roles.ts`                     |

**Rule:** every workspace-scoped Server Action goes through
`workspaceAction(permission, …)`. Route Handlers start with
`requirePermission(permission)`. Pages use `requirePagePermission`.
Permissions are always checked on the server; hiding a button is only a
convenience. There are three documented exceptions:

- Creating a workspace uses `requireUser()`, since the user may have no
  workspace yet.
- Switching workspace uses `requireUser()` plus a membership check on the
  target workspace.
- Accepting an invitation uses `requireUser()`: the person is not a member
  yet. The token and the invited email are the check.

The auth actions themselves (log in, sign up, password reset) run before
there is a user.

## 8. Technical building blocks in place

| Area             | What exists                                                                                                                                                                                                                   | Where                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Framework        | Next.js 16 App Router, TypeScript strict                                                                                                                                                                                      | `src/app`                                                                                                   |
| UI               | Tailwind CSS v4, shadcn/ui (sidebar, sheet, dialog, alert-dialog, dropdown-menu, table, badge, avatar, checkbox, textarea, tooltip, sonner toasts, card, field, input, native-select, …); next-themes for dark mode           | `src/components/ui`, `src/components/providers`                                                             |
| App shell        | Sidebar + top bar; navigation config                                                                                                                                                                                          | `src/app/app/layout.tsx`, `src/components/app`, `src/config/navigation.ts`                                  |
| Email            | `sendEmail()` stub (no provider yet, `TODO(email)`)                                                                                                                                                                           | `src/server/email/send-email.ts`                                                                            |
| Branding         | App name, description, colours (light/dark), logo path                                                                                                                                                                        | `src/config/brand.ts`, `public/brand/`                                                                      |
| Auth / Supabase  | Browser, server and proxy clients; session refresh + route protection; auth Server Actions; callback route                                                                                                                    | `src/lib/supabase/*`, `src/proxy.ts`, `src/app/(auth)`, `src/app/auth/callback`                             |
| Database         | Prisma 7 client via pooled connection; CLI via direct connection                                                                                                                                                              | `src/server/db.ts`, `prisma7.config.ts`                                                                     |
| Schema / seed    | 39-table schema, three migrations, plan seed                                                                                                                                                                                  | `prisma/`, `src/config/plans.ts`                                                                            |
| Metrics          | Per-network metric catalog generated from the reference doc                                                                                                                                                                   | `src/lib/metrics/catalog.ts`, `scripts/`                                                                    |
| Env validation   | Zod-validated public and server env                                                                                                                                                                                           | `src/lib/env.ts`, `src/server/env.ts`                                                                       |
| Client data      | TanStack Query provider                                                                                                                                                                                                       | `src/components/providers/app-providers.tsx`                                                                |
| Dates            | UTC storage, display in user time zone, wall-clock input → UTC                                                                                                                                                                | `src/lib/dates.ts`                                                                                          |
| Forms/validation | React Hook Form + Zod; the same schema validates on the client and in the Server Action                                                                                                                                       | `src/lib/auth/schemas.ts`, `src/lib/settings/schemas.ts`, `src/components/forms`, `src/components/settings` |
| Tests            | Vitest unit tests (roles, permission matrix, schemas, invitations, audit formatting, navigation); Playwright smoke, auth and workspace-admin tests (test accounts auto-deleted); live-DB isolation and settings-service tests | `tests/unit`, `tests/e2e`, `tests/db`                                                                       |

## 9. Environment variables

Parts 3 and 4 add no required variables. The Supabase dashboard settings auth needs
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
