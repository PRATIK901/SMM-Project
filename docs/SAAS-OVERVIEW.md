# Socialdesk — what is in the product

A living description of the SaaS as it exists **right now**. It is updated at
the end of every build part (see CLAUDE.md, rule 8). "Socialdesk" is a
placeholder name set in `src/config/brand.ts`.

_Last updated: Part 7 — publishing: composer, fan-out, calendar, sent posts, scheduler endpoint (2026-12-05)._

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
| 5    | Provider adapter layer, Demo provider, Settings → Profiles, token encryption, plan limit, demo data         | Done   |
| 6    | Media library: private Supabase Storage bucket and policies, uploads checked by bytes, URL import           | Done   |
| 7    | Publishing: composer, fan-out, calendar (month/week/list), reschedule, sent posts, monthly limit, scheduler | Done   |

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
- Inbox, Cases, Reports and Listening are "Coming soon"
  placeholders.

**Dashboard (`/app`)**: welcome message, current workspace and role, plan,
trial status and trial end date (in the workspace's time zone).

- **Load demo data** (admins and owners, shown while the workspace has no
  connected profiles). Creates, in a group called "Demo data":
  - one demo profile per network (all 13), as many as the plan allows; the
    message says which networks were left out;
  - 90 days of messages for each (Google My Business: 30 days, as the doc
    requires), daily profile metrics and lifetime post metrics;
  - published posts (the 3 newest per publishing network, linked to their
    messages), 3 scheduled posts and 1 draft;
  - up to 6 cases from recent DMs and reviews (with the profile's replies);
  - two listening topics (`BRAND_HEALTH`, `INDUSTRY_INSIGHTS`) with themes
    and 90 days of listening messages.
  - Idempotent: loading again does nothing. Takes about 30 seconds.
- **Clear demo data** removes exactly that (profiles marked `demoData`, the
  demo group and its posts, topics and cases). Profiles added one by one on
  the Profiles page are kept.

**Publishing (`/app/publishing`)**

Everyone in the workspace can see it; members, admins and owners can create,
edit, reschedule and delete (viewers get no "New post" button, can't drag,
and the composer pages show "no access"; the Server Actions refuse them too).

- **Composer** (`/app/publishing/new`, and `/app/publishing/posts/<id>` to
  edit; a full page):
  - **Group, then profiles** from that group. The doc's rule "Multiple
    profiles on a post must exist within the same group" is enforced on the
    server (a profile from another group or workspace is refused); changing
    the group clears profiles and tags from the old one. Only profiles whose
    network can publish (the doc's publishing list) are offered; disconnected
    ones never, and ones needing reconnection only for drafts.
  - **Text** with a character counter (counts what people see as
    characters, so an emoji with a skin tone is 1). No per-network length
    limit is shown: the doc gives none. **Per-network versions** are
    optional tabs ("Facebook version"); a network without one uses the main
    text. Stored in `publishing_post_network_texts` (doc: text "optional -
    per network").
  - **Media** from the library or uploaded on the spot, **drag to reorder**
    (plus up/down buttons); the order is saved as `position`, as in the doc
    ("The order of objects in this array determines the media order on the
    post"). The media rules note from Part 6 is shown here.
  - **Facebook video tracking** (universal video ID ≤ 255 characters, up to
    25 custom labels of ≤ 255 characters, one per line) appears only for a
    video when a Facebook profile is selected. It is stored only in that
    case, as the doc says it is "ignored for all other media types and
    networks".
  - **Tags:** only active tags available in the chosen group (any-group tags
    or tags linked to the group).
  - **Send times:** one or more, entered in the workspace time zone, shown as
    "This makes N scheduled posts (P profiles × T times)". Seconds are
    rounded down to the minute and every time must be in the future (after
    rounding, so a time later in the current minute is refused), as the doc
    says.
  - **Actions:** **Save as draft** (times optional; a draft is never sent),
    **Schedule** (needs a time), **Publish now** (one delivery per profile at
    the current minute, sent straight away; results go to Sent posts).
  - **Media a profile can't take:** before saving, the server checks each
    profile against its provider (the `uploadMedia` capability and the
    `validateMedia` hook). If some would be dropped, nothing is saved and the
    composer lists them ("LinkedIn …: can't post media") with **Continue
    without them** or **Go back**: never a silent drop. If every profile
    would be dropped, saving is refused. The Demo provider accepts any media
    on its publishing networks, so with demo profiles nothing is dropped.
  - Posts with any delivery already sent can't be edited or deleted; their
    other deliveries can still be rescheduled or deleted.
- **Fan-out** (the doc's "Draft Post Fan-out"): saving creates one
  `PublishingPost` and one `PostDelivery` per profile per send time (2
  profiles × 2 times = 4 deliveries). Editing replaces the post's profiles,
  media, tags, texts and deliveries.
- **Calendar** (default view) in the workspace time zone:
  - **Month** (6 weeks from Monday), **week** (7 days × 24 hours) and **list**
    (the month, by day, plus "Drafts without a send time"). Previous / Today /
    Next; the view and date live in the URL.
  - **Filters:** profile, group, tag, status (Draft, Scheduled, Published,
    Failed).
  - Each item shows a network marker, the first file's thumbnail (with a
    count when there are several), the time and the text.
  - **Drag to reschedule:** onto another day (month view keeps the time) or
    another hour (week view keeps the minutes). Rounding, "in the future" and
    the monthly limit apply; a FAILED delivery moved this way is retried.
    Published ones can't move.
  - **Click** an item: text, status, failure reason, **Edit post**, **Delete
    this one** (just that profile and time; a scheduled post left with no
    deliveries is deleted, a draft stays) and **Delete whole post**.
- **Sent posts** (`/app/publishing/sent`): published deliveries, newest
  first, 50 per page: time, profile, text, thumbnail, up to 4 lifetime
  metrics from the latest snapshot (labels from the metric catalog; the full
  set comes with Reports, Part 11), **Open message** (links to
  `/app/inbox?message=<id>`, which the Inbox will open in Part 9) and the
  network link when the message has one.
- **Monthly limit** (`Plan.maxScheduledPostsPerMonth`): every delivery of a
  non-draft post counts in the calendar month of its send time, in the
  workspace time zone: scheduled, published and failed alike, Publish now
  included; drafts don't count. Saving or rescheduling over the limit is
  refused with the month and the numbers. The check locks the workspace row,
  so two saves at once can't both pass. (The seeded plans are unlimited.)
- **Scheduler:** `GET` or `POST /api/cron/publish-due` with
  `Authorization: Bearer <CRON_SECRET>` sends every due delivery (PENDING,
  non-draft, send time reached), up to 50 per call, oldest first. Each is
  claimed before sending, so overlapping calls never send twice. Without
  `CRON_SECRET` the endpoint answers 401 to everyone. **Something must call
  it every minute** in each deployment (Vercel Cron, Supabase pg_cron +
  pg_net, GitHub Actions…); nothing does yet.

**Media library (`/app/media`)**

- Everyone in the workspace can see it; members, admins and owners can upload
  and delete (the "publishing" permission).
- **Grid** of files, newest first, 48 at a time ("Show more"): thumbnail,
  file name, type (Photo / Video / Document), size, date added and who added
  it. Thumbnails are short-lived signed URLs (1 hour): PNG, GIF, WebP, JPEG
  and AVIF show the image, videos show their first frame, everything else
  (HEIC/HEIF, PDF, subtitles, or a video the browser can't play) shows an
  icon.
- **Upload** by drag and drop or "choose files" (several at once, one after
  another, with progress). Accepted types are exactly the reference doc's
  supported media types table (21 content types). The type is decided by the
  file's **bytes**, not its name or the browser's guess: a text file named
  `.png` is refused, and a PDF named `.jpg` is stored as a PDF.
  - The browser checks the bytes first, then uploads straight to Supabase
    Storage as the signed-in user; the server then re-reads the stored
    file's first 4 KiB and real size and only then adds it to the library.
    A file that fails is deleted from storage again.
  - Files up to 50 MiB go up in one request. Larger files would use
    Supabase's resumable (TUS) upload, in 6 MB chunks as Supabase requires,
    **but this project's limit is 50 MiB** (measured; Free plan), so larger
    files are refused with "The largest file you can upload is 50 MiB". On a
    paid plan, raise the global limit in the Supabase dashboard and
    `MEDIA_MAX_FILE_SIZE_MB`, then rerun `npm run storage:setup`.
- **Upload from a URL:** the server downloads a public http(s) file (30-second
  limit, 50 MiB cap, at most 3 redirects), checks its bytes and stores it. It
  refuses links that resolve to private, loopback, link-local or reserved
  addresses (checked again on every redirect), and links with a user name or
  password. The file name comes from `Content-Disposition` or the URL.
- **Search** by file name (case-insensitive) and **filter** by type; both
  live in the URL (`?q=…&type=PHOTO|VIDEO|DOCUMENT`).
- **Delete** (after a confirm) is refused while a scheduled post uses the
  file (any delivery still pending or publishing): "It's used by 1 scheduled
  post. Remove it from that post first." Otherwise the file is removed from
  any draft or sent post that used it, then deleted from the library and
  from storage.
- **Media rules note** (on the page, and ready for the post composer):
  each network has its own media rules, and files are posted as uploaded,
  never converted, as the reference doc says. No per-network limits are
  invented: providers get an optional `validateMedia` hook (see section 6)
  that a real network adapter fills in from that network's docs.

**Settings (`/app/settings/*`, admins and owners; checked on the server)**

- **General:** workspace name and time zone.
- **Profiles** (social profiles):
  - "Connect a profile" lists all 13 networks with what each supports. No
    network has a real connection yet, so each offers **Add demo profile**
    (a fictional brand with 30 days of history).
  - Table: name, handle, network, status (Connected / Needs reconnecting /
    Disconnected), last synced (workspace time zone), groups, and the
    actions the profile's capabilities allow: **Sync**, **Disconnect**,
    **Remove**.
  - **Disconnect** keeps the history, deletes stored tokens and stops the
    profile counting toward the plan. **Remove** (after a confirm) deletes
    the profile with its messages, metrics and deliveries.
  - **Plan limit:** every profile that isn't disconnected counts, demo ones
    included. The check locks the workspace row, so two requests at once
    can't both pass. (The seeded plans have no limit yet.)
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
  a group (profiles come from Settings → Profiles).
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
- Profiles: `profile.connected`, `profile.disconnected`, `profile.removed`.
- Demo data: `demo_data.loaded`, `demo_data.cleared`.
- Media: `media.uploaded`, `media.imported` (from a URL, with the URL),
  `media.deleted`.
- Publishing: `post.created`, `post.updated` (with the action: draft,
  schedule or publish_now, profile and delivery counts, and any dropped
  profiles), `post.deleted`, `delivery.rescheduled` (from → to),
  `delivery.deleted`.

Labels for all of these are in `src/lib/audit/actions.ts`. Each change and its
audit entry are written in the same database transaction.

**Roles** (single source: `src/lib/auth/permissions.ts`):

| Permission                                                           | Viewer | Member | Admin | Owner |
| -------------------------------------------------------------------- | :----: | :----: | :---: | :---: |
| View the workspace                                                   |   ✓    |   ✓    |   ✓   |   ✓   |
| Publishing, inbox, cases, media uploads and deletes                  |        |   ✓    |   ✓   |   ✓   |
| Settings (general, profiles, groups, tags, teams, queues), demo data |        |        |   ✓   |   ✓   |
| Users (invite, change role, remove)                                  |        |        |   ✓   |   ✓   |
| Billing, delete workspace, audit log                                 |        |        |       |   ✓   |

Only an owner can grant OWNER, or act on an owner.

## 4. Pages / routes

| Route                                                        | Access                                 | What it shows                                                                           |
| ------------------------------------------------------------ | -------------------------------------- | --------------------------------------------------------------------------------------- |
| `/`                                                          | public                                 | Landing (app name, tagline, "Get started" and "Log in")                                 |
| `/signup`                                                    | signed out                             | Sign-up form + Google; "Check your email" state; honours `?next=` (used by invitations) |
| `/login`                                                     | signed out                             | Log-in form + Google; honours `?next=` return URL                                       |
| `/forgot-password`                                           | public                                 | Request a password-reset email                                                          |
| `/reset-password`                                            | via email link                         | Set a new password (needs the recovery session from the link)                           |
| `/auth/callback`                                             | route handler                          | Finishes Google sign-in and email links (`code` or `token_hash`)                        |
| `/onboarding`                                                | signed in                              | Create a workspace (`?new=1` to create another)                                         |
| `/invite/[token]`                                            | public                                 | Accept an invitation (see Users settings)                                               |
| `/app`                                                       | member                                 | Dashboard; Load / Clear demo data (admin, owner)                                        |
| `/app/inbox`, `/app/cases`, `/app/reports`, `/app/listening` | member                                 | "Coming soon" placeholders                                                              |
| `/app/publishing`                                            | member (edit: member and up)           | Calendar (`?view=month\|week\|list&date=&profile=&group=&tag=&status=`)                 |
| `/app/publishing/new`, `/app/publishing/posts/[postId]`      | member and up                          | Composer: new post, edit post                                                           |
| `/app/publishing/sent`                                       | member                                 | Sent posts with lifetime metrics (`?before=` pages back)                                |
| `/api/cron/publish-due`                                      | `Bearer CRON_SECRET`                   | Scheduler: sends due deliveries                                                         |
| `/app/media`                                                 | member (upload, delete: member and up) | Media library (`?q=`, `?type=`, `?limit=`)                                              |
| `/app/settings`                                              | —                                      | Redirects to `/app/settings/general` (`next.config.ts`)                                 |
| `/app/settings/general`                                      | admin, owner                           | Workspace name and time zone                                                            |
| `/app/settings/users`                                        | admin, owner                           | Members, invitations                                                                    |
| `/app/settings/profiles`                                     | admin, owner                           | Social profiles: connect (demo), status, sync, disconnect, remove                       |
| `/app/settings/groups`                                       | admin, owner                           | Groups and their profiles                                                               |
| `/app/settings/tags`                                         | admin, owner                           | Tags                                                                                    |
| `/app/settings/teams`                                        | admin, owner                           | Teams and their members                                                                 |
| `/app/settings/queues`                                       | admin, owner                           | Queues and their teams                                                                  |
| `/app/settings/audit-log`                                    | owner                                  | Audit log (`?before=` pages back)                                                       |

Settings pages check the permission on the server and show a "You don't have
access" notice to other roles; the data is not loaded for them.

Signed-out visitors to `/app/**` or `/onboarding` are redirected to
`/login?next=<original URL>` by the proxy. Signed-in visitors to `/login` or
`/signup` go to the app.

## 5. Data model

Full details, ER summary and the list of app-only fields:
**`docs/DATA-MODEL.md`**. Schema: `prisma/schema.prisma`. Migration
`20261204120000_init`, `20261204200000_audit_log_account_events` and
`20261205090000_invitations_team_members`, `20261206090000_demo_data_flags`
and `20261207090000_publishing_network_texts` are applied to Supabase.

- **40 tables** in 10 areas: tenancy (users, workspaces, memberships,
  invitations),
  organisation (groups, teams, team members, queues, tags), social profiles, media,
  publishing (posts, target profiles, ordered media, tags, per-network
  texts, deliveries),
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
- **Demo data markers:** `SocialProfile.demoData` and `Group.demoData` mark
  what "Load demo data" created, so "Clear demo data" removes only that.
- **Media files** live in a private Supabase Storage bucket (one per
  environment, `SUPABASE_STORAGE_BUCKET`) at `<workspaceId>/<mediaId>`.
  `MediaAsset` keeps the path, content type (from the bytes), size, original
  file name, `mediaType` and uploader. No schema change was needed.
- **Storage policies** (created by `npm run storage:setup`, see
  `scripts/storage-setup-sql.ts`) on `storage.objects` for that bucket: any
  member of the workspace named by the path's first folder can read;
  owners, admins and members can upload and delete; nobody can overwrite.
  The role is looked up by `app_private.storage_workspace_role()`, a
  `SECURITY DEFINER` function in a schema the Data API doesn't expose. The
  bucket is private, limited to the 21 documented content types and to
  `MEDIA_MAX_FILE_SIZE_MB`.
- **Social profile tokens** (`accessTokenEncrypted`, `refreshTokenEncrypted`)
  are AES-256-GCM encrypted with `ENCRYPTION_KEY`, bound to the profile id
  and slot. Demo profiles store none. They are never selected for pages.
- **Invitations** store a token hash, never the token. **Team members** point
  at the member's workspace membership (composite key), so only members can
  be on a team, and removing a member removes them from every team.
- **Repositories** (`src/server/repositories/`): users, memberships,
  invitations, workspaces, plans, subscriptions, audit logs, groups, tags,
  teams, queues, social profiles, messages, metrics, deliveries, demo data,
  media, publishing.
  - The scheduler's due-delivery lookup (`findDueDeliveries`) is the second
    global query: it returns only ids and workspace ids, and each delivery
    is then published in its own workspace.
  - Every query filters by `workspaceId`, and updates and deletes are
    `updateMany`/`deleteMany` scoped to the workspace, so an id from another
    workspace matches nothing.
  - The one global lookup is an invitation by token hash: the secret token is
    the scope.
  - Live-database tests prove no read, edit, delete or link can cross
    workspaces.

## 6. Social network providers

All network access goes through adapters in `src/providers/` (details in
`src/providers/README.md`). Adapters never touch the database; services in
`src/server/services/profiles/` and `publishing/` call them and store the
results.

- **`SocialProvider` interface** (`types.ts`): `startConnect` /
  `completeConnect` (OAuth), `refreshCredentials`, `listProfiles`,
  `publish(delivery)`, `uploadMedia`, `fetchMessages(since)`, `sendReply`,
  `likeMessage`, `fetchProfileMetrics(date range)`, `fetchPostMetrics(messages)`
  and `capabilities(network)`, plus an optional `validateMedia(network, media)`
  for per-network media rules. No provider implements it yet (the Demo
  provider deliberately doesn't), so `validateMediaForNetwork()` returns no
  issues until a real adapter brings the network's documented limits.
- **Capabilities are honest.** The UI shows only the actions a profile's
  capabilities allow, and calling an unsupported method throws
  `UnsupportedCapabilityError`; nothing is faked.
- **Registry** (`registry.ts`): real adapters keyed by network, **empty**.
  `getProvider(providerKey, network)` resolves a stored profile's adapter.
- **Demo provider** (`demo/`), for every network, with a seeded random
  generator so the same profile and day always give the same data:
  - realistic fictional profiles (Google My Business with address and store
    code);
  - messages using only the doc's Post Types for that network (posts, ads,
    comments, DMs, mentions, reviews, follower alerts, replies) and only the
    message fields the doc lists for that network;
  - metrics using only the doc's metric keys for that network, and only plain
    counts (breakdowns, rates and durations have no value format in the doc,
    so they're left out); none for networks the doc has no metrics for;
  - publishing returns a matching message, which the publishing service
    stores while marking the delivery PUBLISHED.

| Capability             | Networks                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Publish, upload media  | The doc's publishing list: Instagram, Facebook, Threads, X, LinkedIn, YouTube, TikTok, Pinterest, Google My Business            |
| Inbox (fetch messages) | All 13                                                                                                                          |
| Reply                  | Networks whose Post Types table has a DM, comment or reply type: all except Pinterest and Bluesky                               |
| Like                   | None, until a network's official docs say otherwise                                                                             |
| Profile metrics        | X, Facebook, Instagram, LinkedIn, YouTube, Pinterest, Threads, TikTok (the doc has none for Bluesky, GMB, WhatsApp, app stores) |
| Post metrics           | The same plus Bluesky                                                                                                           |
| Token refresh          | None (demo profiles have no tokens)                                                                                             |

- **Real networks:** `src/providers/networks/<network>.ts` is a placeholder
  for each of the 13 that throws "Not implemented: provide the official API
  docs". None is registered. Each is written only once that network's
  official API documentation is supplied.
- **Publishing service** (`src/server/services/publishing/publish-delivery.ts`):
  claims a PENDING delivery of a non-draft post (so it's never sent twice,
  and drafts never), uploads each file with the provider's `uploadMedia` in
  the post's order (bytes are read lazily, so the Demo provider never
  downloads them), publishes the network's text version or the post's
  text, stores the message linked to the post and marks the delivery
  PUBLISHED, or FAILED with the reason. Facebook tracking is passed only for
  Facebook videos.
- **Which profiles can take a post's media:** `mediaProblemForProfile()` in
  `registry.ts`, from the provider's `uploadMedia` capability and
  `validateMedia` hook only.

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

| Area             | What exists                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Where                                                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Framework        | Next.js 16 App Router, TypeScript strict                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `src/app`                                                                                                   |
| UI               | Tailwind CSS v4, shadcn/ui (sidebar, sheet, dialog, alert-dialog, dropdown-menu, table, badge, avatar, checkbox, textarea, tooltip, sonner toasts, card, field, input, native-select, …); next-themes for dark mode                                                                                                                                                                                                                                                                                                                                                                                           | `src/components/ui`, `src/components/providers`                                                             |
| App shell        | Sidebar + top bar; navigation config                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `src/app/app/layout.tsx`, `src/components/app`, `src/config/navigation.ts`                                  |
| Email            | `sendEmail()` stub (no provider yet, `TODO(email)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `src/server/email/send-email.ts`                                                                            |
| Branding         | App name, description, colours (light/dark), logo path                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `src/config/brand.ts`, `public/brand/`                                                                      |
| Auth / Supabase  | Browser, server and proxy clients; session refresh + route protection; auth Server Actions; callback route                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `src/lib/supabase/*`, `src/proxy.ts`, `src/app/(auth)`, `src/app/auth/callback`                             |
| Database         | Prisma 7 client via pooled connection; CLI via direct connection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `src/server/db.ts`, `prisma7.config.ts`                                                                     |
| Schema / seed    | 39-table schema, three migrations, plan seed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `prisma/`, `src/config/plans.ts`                                                                            |
| Metrics          | Per-network metric catalog generated from the reference doc                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `src/lib/metrics/catalog.ts`, `scripts/`                                                                    |
| Env validation   | Zod-validated public and server env                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `src/lib/env.ts`, `src/server/env.ts`                                                                       |
| Media storage    | Private bucket + policies (`npm run storage:setup`), byte sniffing for the 21 doc types, browser upload (single request or TUS), safe URL download, signed preview URLs                                                                                                                                                                                                                                                                                                                                                                                                                                       | `scripts/setup-storage.ts`, `src/lib/media`, `src/server/services/media`, `src/components/media`            |
| Client data      | TanStack Query provider                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `src/components/providers/app-providers.tsx`                                                                |
| Dates            | UTC storage, display in user time zone, wall-clock input → UTC                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `src/lib/dates.ts`                                                                                          |
| Forms/validation | React Hook Form + Zod; the same schema validates on the client and in the Server Action                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `src/lib/auth/schemas.ts`, `src/lib/settings/schemas.ts`, `src/components/forms`, `src/components/settings` |
| Tests            | Vitest unit tests (roles, permission matrix, schemas, invitations, audit formatting, navigation, encryption, provider tables vs the doc, Demo provider, media types vs the doc, byte sniffing, URL download guard, rounding, fan-out, monthly counting across time zones, composer limits, cron auth); Playwright smoke, auth, workspace-admin, profiles, media and publishing tests (test accounts auto-deleted); live-DB isolation, settings-service, profile, media (including the storage policies) and publishing tests (fan-out, rounding, same-group rule, dropped profiles, monthly limit, scheduler) | `tests/unit`, `tests/e2e`, `tests/db`                                                                       |

## 9. Environment variables

Part 5 adds `ENCRYPTION_KEY`, optional until a real network stores tokens.
Part 6 adds `SUPABASE_STORAGE_BUCKET` (required) and `MEDIA_MAX_FILE_SIZE_MB`
(read only by `npm run storage:setup`). Part 7 adds `CRON_SECRET` (optional;
the scheduler endpoint is off without it). Empty optional values (`KEY=`)
count as unset. The Supabase dashboard settings auth needs
(redirect URLs, Google provider, password length) are in `README.md`, step 4.

| Variable                               | Used by            | Purpose                                                                  |
| -------------------------------------- | ------------------ | ------------------------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`             | browser + server   | Supabase project URL                                                     |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser + server   | Supabase publishable (client) key                                        |
| `DATABASE_URL`                         | app, seed, test:db | Pooled Postgres connection (6543)                                        |
| `DIRECT_URL`                           | Prisma CLI         | Direct Postgres connection (5432)                                        |
| `ENCRYPTION_KEY` (optional for now)    | server             | 32-byte base64 key encrypting stored network tokens (AES-256-GCM)        |
| `SUPABASE_STORAGE_BUCKET`              | server, setup      | This environment's private media bucket, e.g. `media-development`        |
| `MEDIA_MAX_FILE_SIZE_MB`               | storage:setup      | Bucket's per-file limit; can't exceed the project's global limit         |
| `CRON_SECRET` (optional)               | scheduler endpoint | 32+ character secret callers send as `Bearer` to `/api/cron/publish-due` |
| `PLAYWRIGHT_PORT` (optional)           | e2e tests          | Port for the test dev server                                             |
| `PLAYWRIGHT_BASE_URL` (optional)       | e2e tests          | Test an already running deployment                                       |
| `E2E_EMAIL_DOMAIN` (optional)          | e2e tests          | Domain for throwaway test accounts (default `example.com`)               |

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
  chunks, 24-hour retention for unused uploads. These describe that API's own
  upload service; our library uses the content types, the 50 MiB
  single-request size and media_type, and stores files on Supabase instead
  (no 24-hour expiry: `MediaAsset.expiresAt` stays null).
- **Cases:** type, priority, status, queue, assignees, tags, linked messages.

## 11. Known gaps

- **Abandoned uploads:** if a browser uploads a file but never finishes
  (closes the tab before the server check), the file stays in storage with no
  library entry. A cleanup job will come with the background-jobs part.
- **Deleting storage files outside the app** needs the Storage API (deleting
  rows in SQL leaves the bytes). Workspace deletion doesn't exist yet; when
  it does, it must remove the workspace's folder through the Storage API.
- **Files over 50 MiB** can't be uploaded on the current (Free) Supabase
  plan; the resumable path is in place for a higher limit but has only been
  checked against Supabase's responses, not with a real large upload.
- **Nothing calls the scheduler yet.** Scheduled posts are sent only when
  something calls `/api/cron/publish-due` (see Publishing). Set
  `CRON_SECRET` and a once-a-minute caller when deploying.
- **Background sends and media bytes:** the scheduler has no user session,
  so it can't read the private bucket. The Demo provider doesn't need the
  bytes; the first real network adapter that uploads files will need a
  server storage key (until then such a send would fail with a clear
  reason). Publish now reads files with the user's session.
- **"Open message"** on Sent posts points at the Inbox, which arrives in
  Part 9.
