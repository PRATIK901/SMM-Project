# Socialdesk — what is in the product

A living description of the SaaS as it exists **right now**. It is updated at
the end of every build part (see CLAUDE.md, rule 8). "Socialdesk" is a
placeholder name set in `src/config/brand.ts`.

_Last updated: Part 12 — listening: topic builder with themes, listening source interface and Demo source, shared filter parser, messages and metrics views and API, data source and Bluesky reposts filters, plan topic limit (2026-12-06)._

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
| 8    | Background jobs: Supabase Cron → `/api/jobs/tick`, jobs table, backoff, rate limits, Settings > System      | Done   |
| 9    | Shared inbox: doc filters, cursor paging, detail pane, reply/like/tag/complete/case, bulk, Realtime updates | Done   |
| 10   | Cases: doc fields and time rules, filters, cursor paging, views, case page, history, round-robin queues     | Done   |
| 11   | Analytics: doc formulas, query service and API, Reports (profile, 9 networks, posts, tags), CSV/PDF export  | Done   |
| 12   | Listening: topics and themes, Demo listening source, filter parser, messages and metrics views and API      | Done   |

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
  - two listening topics (`BRAND_HEALTH`, `INDUSTRY_INSIGHTS`) with keyword
    themes, filled with 90 days from the Demo listening source (as many as
    the plan's topic limit allows).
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
  set is in Reports → Post Performance), **Open message** (links to
  `/app/inbox?message=<id>`, which opens it in the Inbox) and the
  network link when the message has one.
- **Monthly limit** (`Plan.maxScheduledPostsPerMonth`): every delivery of a
  non-draft post counts in the calendar month of its send time, in the
  workspace time zone: scheduled, published and failed alike, Publish now
  included; drafts don't count. Saving or rescheduling over the limit is
  refused with the month and the numbers. The check locks the workspace row,
  so two saves at once can't both pass. (The seeded plans are unlimited.)
- **Sending scheduled posts:** each due delivery becomes a
  PUBLISH_DELIVERY background job (see Background jobs below), so posts go
  out within about a minute of their send time once the tick is set up.

**Inbox (`/app/inbox`, Part 9)**

Every profile's messages in one list, filled by the SYNC_MESSAGES job (and
by replies and published posts). Everyone in the workspace can read it;
members and up can act.

- **Layout:** filters on top, the message list on the left (author picture
  or initials, name, time, network, the doc's post-type description,
  profile, text, and markers for media, replied, completed, in a case and
  tags) and the open message on the right. On small screens the open
  message replaces the list ("Back to messages"). `?message=<id>` opens a
  message directly and is kept in the address bar.
- **Filters** (the reference doc's Messages filters):
  - **Group** (one at a time); **Profiles** must belong to the selected
    group (the profile list narrows to the group, and the server refuses
    others).
  - **Created from / to** (dates in the user's time zone; "to" includes
    that whole day).
  - **Message types**: the doc's `post_type` values with their Post Types
    table descriptions ("IG DM", "FB Comment on a Post"…), grouped by
    network, for the networks of the profiles in view.
  - **Tags**, **Languages** (the `language_code` values present, shown by
    name; "un" = unknown), **Sender ID** (`from.guid`; also set by "More
    from this sender" in the detail pane).
  - **Has action since** (the doc's `action_last_update_time`): a Reply,
    Tag, Like or Complete on or after that day. It can't be before the
    created range, as the doc says.
  - **Sort** by created time, newest or oldest first.
- **Paging:** like the doc, next page only: 50 per page (API maximum 100),
  an opaque cursor (created time + id, so equal times never skip or
  repeat), and an invalid cursor or one from the other sort order is
  refused. The list loads the next page as you scroll (with a "Load more"
  button as well).
- **Detail pane:** author (name, handle, picture), profile, post type,
  time, language, "sent by" for replies sent from the app, title, text,
  review rating, media, link, hashtags, **View on <network>** when the
  message has a link, the conversation (up to 10 earlier messages above,
  up to 100 replies below), tags, the case it is in, response times and
  the action history.
- **Media:** the doc's `visual_media` (photos and videos). The doc says DM
  media URLs don't work, so a missing or broken image shows a "not
  available" placeholder (with that reason for DMs).
- **Actions** (each writes a MessageAction and an audit entry per message,
  in one transaction):
  - **Reply**: only when the profile's provider can reply, the profile is
    connected and the doc has a reply type for that post type (DMs,
    comments, reviews, Threads replies); otherwise the pane says why. The
    reply is sent through the provider, stored in the thread with "sent
    by", and the message gets a REPLY action.
  - **Like**: shown only where the provider supports it (no network yet:
    the Demo provider has none); once per message.
  - **Tag** (add from the tags allowed for the message's profile: any
    group, or one of its groups; removing a tag is audited but is not one
    of the doc's actions), **Complete** (once).
  - **Create case** (type, priority, group, queue; the first message is
    the anchor) and **Add to case** (open cases only). A message can be in
    one case. These write the app's own CASE action, which doesn't count
    for response times or "has action since". The pane's Case section
    links to the case page.
- **Bulk:** tick messages (or "Select all loaded", up to 100 at once) to
  Tag, Complete, Create case or Add to case.
- **Response times** (the doc's `activity_metadata`): the first Reply,
  Tag, Like and Complete, how long after the message each came and who
  did it, plus the last action's time.
- **Live updates** (Supabase Realtime Broadcast, private channel
  `inbox:<workspaceId>`): new and changed messages appear without a
  reload, with a "Live" badge and an announcement ("3 new messages
  arrived."). Database triggers on `messages` send one broadcast per
  workspace per insert or update statement, carrying only message ids; an
  RLS policy on `realtime.messages` lets only members of that workspace
  receive it. Actions bump the message's `updatedAt` so other people's
  open inboxes refresh too.

**Cases (`/app/cases`, Part 10)**

Cases follow the reference doc's Cases endpoint. Everyone in the
workspace can read them; members and up can change them.

- **Fields (as in the doc):** type (General, Support, Lead, Question,
  Feedback or none), priority (Critical, High, Medium, Low, Undefined),
  status (Open, On hold, Closed), queue, assignees (`assigned_to`),
  `assigned_by` (a person, or the queue's round-robin rule), `created_by`,
  `created_time`, `updated_time`, `latest_activity_time`,
  `last_closed_time`, and tags with who added each and when
  (`tags[].updated_by` / `updated_time`). Messages carry the doc's
  `is_anchor` and `case_message_direction`.
- **Time rules (the doc's definitions, in `src/lib/cases/times.ts`):**
  - `updated_time` changes only on metadata changes: status, priority,
    type, queue, assignees and tags.
  - `latest_activity_time` changes on those too, and on internal comments
    and new social messages (to the message's time).
  - `last_closed_time` is set each time the case is closed and kept when
    it is reopened. `created_time` never changes.
  - Setting a field to the value it already has changes nothing. Times
    never move backwards. Each change locks the case row first, so two
    changes at once can't overwrite each other's times.
- **Messages in a case:**
  - Created from the Inbox (one or more messages; the first selected is
    the anchor), or added later with "Add to case" (open cases only).
  - A reply sent from the app (in the case or in the Inbox) to a message
    in a case joins it as **Sent**.
  - Replies that message sync brings in to a message in a case join it as
    **Received** (or Sent when the profile itself wrote them, from the
    provider's `sentByProfile`), including replies to those replies.
- **List:** a table with the anchor message's text and author, network,
  type, message and comment counts, tags, status and priority, queue,
  assignees, and the created, updated and latest activity times.
  - **Filters (the doc's):** created, updated and latest activity date
    ranges (days in your time zone; "to" includes the whole day; the
    updated and activity ranges can't start before the created range),
    status, priority, type, queue, tags (has any of), "without tags" (the
    doc's `tag_id.neq`), assigned to, assigned by (people or "Queue
    round-robin") and created by. Filters live in the address bar.
  - **Sort** by created or updated time, either direction (default newest
    created first).
  - **Paging** like the doc: 50 per page (API max 100), "Next page" only
    (plus "Back to the first page"), an opaque cursor tied to the sort.
    The doc's API also requires a date filter of at most a week; this
    page doesn't, as that is a limit of its API.
  - **Views:** All cases, My cases (assigned to you) and one per queue,
    each with its number of open cases.
- **Case page (`/app/cases/<id>`):**
  - A single **timeline** in time order: the messages (received ones on
    the left, sent ones indented, with the anchor marked, media, "Open in
    Inbox" and the network link), internal comments, and the history:
    created, status, priority, type and queue changes (from → to),
    assignment changes (including the round-robin pick), and tags added
    or removed, each with who and when.
  - **Write:** an internal comment, or a reply to one of the case's
    received messages that can be replied to (same rules as the Inbox).
  - **Side panel:** status, priority, type and queue (each saves on
    change), assignees (members and up; viewers can't be assigned), tags
    with who added them and when, and the time and people fields.
- **Round-robin assignment:** a queue setting (Settings → Queues,
  "Assign new cases round-robin"). A new case created in such a queue is
  assigned to the next member of the queue's teams, in a fixed order,
  wrapping around; viewers are skipped and members who left the teams are
  skipped. The case's `assigned_by` is then the rule. Only new cases are
  assigned this way; moving a case into the queue doesn't reassign it.

**Reports (`/app/reports`, Part 11)**

Everyone in the workspace can read reports. Figures come from the stored
daily profile metrics and post lifetime metrics that sync jobs fill, and
from the doc's formulas.

- **Filters on every report** (kept in the address bar and carried
  between reports): profiles (default: all, at most 100, the doc's limit)
  and a period (default: the 28 days up to yesterday; at most 1 year, the
  doc's limit). The previous period is the same number of days just
  before.
- **Dates:**
  - Daily profile figures are stored on the date the network reports
    (the doc's "Profile Time Zone" table: UTC for X, LinkedIn, Pinterest
    and TikTok; PST/PDT for Facebook, Instagram and YouTube; the doc lists
    none for Threads and Bluesky). Each network report says which.
  - Syncs take "yesterday" in the network's own time zone as the last
    complete day.
  - Post Performance and Tag Performance pick posts by publish time in
    your time zone.
- **Calculated metrics** (`src/lib/metrics/formulas.ts`) evaluate exactly
  the formulas in the doc, per network:
  - Engagements, Engagement Rate per Follower / per Impression / per Reach,
    Click-Through Rate, Net Follower Growth, Shares (Threads, Bluesky),
    Video Reactions, Video Engagements, Video Engagements Per View and
    Content Click Other (YouTube).
  - "Followers" is the last available `lifetime_snapshot.followers_count`
    in the period; for a post, its profile's.
  - A division by zero, missing data, or a term the doc lists no metric
    for on that network shows "—". The doc has no profile metrics for
    YouTube's Video Engagements terms, no Impressions for TikTok, and no
    Post Link Clicks for Instagram posts, so those show "—" with the
    reason.
  - Where the doc gives two terms of one sum the same key (Instagram post
    Engagements: Comments and Story Replies are both
    `lifetime.comments_count`), the key is added once.
- **Adding up a period:** daily counts are summed;
  `lifetime_snapshot.*` takes the last available value; rates and scores
  aren't added up ("—" with a note).
- **Profile Performance:** followers, net follower growth, impressions,
  engagements, engagement rate (per impression; profiles that report both)
  and posts sent, each with the previous period and the change. Also a
  daily trend chart (impressions, engagements, net follower growth) and a
  per-profile table.
- **Network reports** (X, Facebook, Instagram, LinkedIn, YouTube,
  Pinterest, Threads, TikTok, Bluesky; `/app/reports/networks/<network>`):
  - Only that network's metrics from the catalog: every profile metric and
    calculated profile metric (with its formula), with the previous period.
  - A daily trend chart for the metric you pick.
  - Demographics where the doc lists them (followers by age and gender,
    city, country, gender, job function, seniority) as bar charts; the
    latest breakdown in the period, added up across profiles.
  - Totals of the posts published in the period, with calculated post
    metrics.
- **Post Performance** (`/app/reports/posts`):
  - Published posts with selectable metric and calculated columns, sorted
    by publish time or any column (no value last), 50 per page (the doc's
    default), at most 10,000 posts (the doc's cap).
  - Filters: profile, tag, content category and post type.
- **Tag Performance** (`/app/reports/tags`): posts, impressions,
  engagements, engagement rate and video views per tag. A post with
  several tags counts under each; untagged posts are "No tag".
- **Premium Analytics Required:** metrics the doc marks so (and formulas
  that use them, e.g. YouTube Video Engagements, which uses Annotation
  Clicks) have a "Premium" badge and appear only on plans with
  `premiumAnalytics` (Pro and Agency). Other plans see how many are
  hidden. The API refuses them with a 400.
- **Export:** every report has "Export CSV" and "Export PDF" (in the
  browser; jsPDF). The export holds the report's notes and tables, with
  the same formatted figures. CSV cells that a spreadsheet would run as a
  formula are made safe.
- **Charts:** Recharts, coloured with the brand's chart tokens
  (`--chart-1…5` in `src/config/brand.ts`): a colour-blind-safe set, each
  at least 4.5:1 against the light and dark backgrounds. Lines also differ
  by dash pattern. Each chart has a label and a "Show the numbers" table.
- **Analytics API** (in the doc's request style, JSON `POST`, any member):
  - `/api/analytics/profiles`: `filters`
    (`customer_profile_id.eq(…)`, `reporting_period.in(a..b)`), `metrics`,
    `page`, `limit` (default 1000).
  - `/api/analytics/posts`: `filters` (`customer_profile_id.eq(…)`,
    `created_time.in(…)`, `internal.tags.id.eq(…)`, `guid.eq/neq(…)`),
    `metrics`, `fields` (default `guid`), `sort` (default
    `created_time:desc`), `timezone`, `page`, `limit` (default 50).
  - Ranges follow the doc: `..` includes the end, `...` doesn't. At most
    100 profiles, 1 year, 10,000 results.
  - Responses are `{ data, paging: { current_page, total_pages } }`; a
    page past the last one is a 400.
  - Profile and tag ids are this app's ids (UUIDs).

**Listening (`/app/listening`, Part 12)**

Topics collect public conversation about keywords, plus the posts of the
workspace's connected profiles. Everything is built on the
`ListeningSource` interface (`src/providers/listening/`); the only source is
the Demo source, which generates realistic messages. No real data source is
called.

- **Topic list:** name, type, group, networks, keywords, message count, last
  collected; "N of M topics" against the plan's `maxTopics`. At the limit
  "New topic" is disabled, and the server refuses a create with "Your plan
  allows N listening topic(s)…" (checked with the workspace row locked, so
  two creates can't both take the last slot).
- **Topic builder** (`/app/listening/new`, edit at `…/[topicId]/edit`;
  members and up): name, topic type (free text in the doc's style, e.g.
  `BRAND_HEALTH`, with the doc's examples suggested), description, group,
  keywords to include with **any / all**, words to exclude, networks (the
  doc's listening networks; X isn't offered, as the doc says its data isn't
  available), and theme groups with keyword themes. Words match whole
  words, case-insensitive, in the message text, title, hashtags and
  keywords. Creating a topic fills it with the last 30 days at once; a
  changed query (keywords, any/all, exclusions, networks) empties and
  refills it; changed themes are re-applied to stored messages. Created,
  updated and deleted topics are audited.
- **Collection:** the `COLLECT_LISTENING` job runs hourly per topic, from
  the last collection (1 h overlap). Messages are de-duplicated by guid.
  Connected-profile posts are kept as they are; public messages must match
  the topic's query. Each message gets the ids of the themes it matches
  (`document.theme_ids`).
- **Metrics tab** (`/app/listening/[topicId]`): all 14 Topic Metrics as
  totals; volume and sentiment over time (by day up to 92 days, by month
  beyond); share by network; top keywords; top countries and cities; and a
  table of all 14 metrics broken down by any of the doc's 11 dimensions.
- **Messages tab** (`…/messages`): message cards with the doc's Listening
  Message Fields (only those the doc lists for the message's network),
  metrics, themes, and "All fields" (the API's JSON for the message). Sort
  by created time or a metric; page size 25 / 50 / 100 (default 50, max
  100, the doc's).
- **Filters** (both tabs, kept in the URL): period (from / to, at most 366
  days), text search (`text.match`), networks, sentiment, **data source**
  (all / public only / connected profiles only, the doc's "Filtering by
  Data Source": `profile.neq(…)` / `profile.eq(…)` with the workspace's
  profile ids), **Include Bluesky reposts** (the doc's
  `scale_metrics_with_reposts`; reposts are left out otherwise), and
  advanced filters in the doc's syntax, one per line, checked by the
  shared parser before they're applied. "Filters sent" shows the filter
  strings the page used.
- **Shared filter parser** (`src/lib/listening/filters.ts`), used by the
  pages and the API: the doc's operators `eq`, `neq`, `gt`, `gte`, `lt`,
  `lte`, `in` (`a..b` inclusive, `a...b` exclusive), `exists` and `match`
  (`AND` / `OR`, quoted phrases); values typed per field; clear errors.
  Comma-separated clauses in one string are OR'd; separate strings are
  AND'd. A date without a time means midnight in the request's time zone.
- **API** (members): `GET /api/listening/topics` (the doc's Customer Topics
  shape); `POST /api/listening/topics/[topicId]/messages` and
  `…/metrics` take the doc's request bodies (`fields`, `filters`, `sort`,
  `page`, `limit`, `timezone`, `metrics`, `dimensions`,
  `scale_metrics_with_reposts`) and answer 400 with the reason for a bad
  request and 404 for another workspace's topic. Part 14 will expose these
  publicly.
- **Metric rules:** `messages_count` counts messages; `authors_count`
  counts distinct authors (author guid, or network plus name);
  `from.followers_count` sums followers once per unique author;
  `engagements` and the other counts sum the message's own values. The
  demo source fills `quote_count` and `repost_count` on Bluesky only and
  `reshare_count` on Tumblr only; `distribution_type` is stored as the
  source gives it.

**Background jobs (Part 8)**

Work that happens without a user: sending scheduled posts, syncing
profiles, refreshing sign-ins and cleaning up.

- **Tick:** Supabase Cron (pg_cron) calls `POST /api/jobs/tick` every
  minute through pg_net, with the shared secret in the `x-jobs-secret`
  header. The cron job and its SQL function are created by the
  `20261208090100_jobs_tick_cron` migration (already applied); the URL and
  secret live in Supabase Vault (`jobs_tick_url`, `jobs_secret`), set with
  `npm run jobs:setup`. Until they are set the cron job runs and does
  nothing. Vercel Cron isn't used (Hobby allows one run a day). Locally,
  `npm run jobs:dev` calls the dev server every minute instead.
- **The route** checks the secret in constant time (both sides hashed, then
  `timingSafeEqual`); without `JOBS_SECRET` every call gets 401. It queues
  what's due, replies `202` with the counts, then runs jobs after the reply
  (`after()`), claiming batches of 10 for up to 45 s (`maxDuration` 60 s,
  within Vercel Hobby's 300 s). Anything not done stays queued for the next
  tick.
- **Jobs table** (`jobs`): type, payload, status (Queued, Running,
  Succeeded, Failed), attempts, max attempts (5), run after, locked at, last
  error (or the success note), a unique de-duplication key, finished at.
  Every job belongs to one workspace.
- **Claiming:** `UPDATE … FROM (SELECT … FOR UPDATE SKIP LOCKED)`: due
  queued jobs, oldest first; two ticks at once never take the same job. The
  claim marks it Running, stamps `lockedAt` and counts the attempt. A job
  Running for over 5 minutes was interrupted and is claimed again; results
  are recorded only under the same lock, so a presumed-dead run can't
  overwrite a newer one.
- **Failures:** retried with exponential backoff (30 s, 1, 2, 4 … minutes,
  max 1 hour, plus up to 20% jitter; a provider's "retry after" is
  respected), and Failed after 5 attempts. Permanent errors fail at once.
  A rate-limit wait doesn't use up an attempt. Job times come from the
  app's clock (the database's may differ by seconds).
- **Job types** (each calls the profile's provider through the registry, so
  the Demo provider works today):

  | Type                 | Queued                                                     | Does                                                                                         |
  | -------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
  | PUBLISH_DELIVERY     | for each due delivery (pending, non-draft, time reached)   | Publishes it (below)                                                                         |
  | SYNC_MESSAGES        | every 15 min per connected profile that can fetch messages | New messages since the last sync (1 h overlap; first sync 30 days), marks the profile synced |
  | SYNC_PROFILE_METRICS | once a day (UTC) per profile with profile metrics          | Daily metrics for the last 3 complete days                                                   |
  | SYNC_POST_METRICS    | every 6 h per profile with post metrics                    | A lifetime-metrics snapshot for the profile's posts of the last 30 days                      |
  | REFRESH_CREDENTIALS  | when a stored token expires within 24 h (real providers)   | Refreshes and re-encrypts tokens; if it finally fails the profile needs reconnecting         |
  | COLLECT_LISTENING    | every hour per listening topic                             | New messages from the listening source since the last run (1 h overlap), themes assigned     |

| CLEANUP | once a day per workspace | Deletes expired or revoked unaccepted invitations, and uploads older than 24 h that never became library files (needs `SUPABASE_SECRET_KEY`) |

The intervals are the app's own choices, in `JOB_SCHEDULE`
(`src/lib/jobs/jobs.ts`). Each tick also marks deliveries stuck in
"publishing" for 10 minutes as failed ("Sending was interrupted…"), and
deletes succeeded jobs after 7 days and failed ones after 30.

- **A delivery is never published twice:**
  - one publish job per delivery and send time (unique key);
  - the job claims the delivery (PENDING → PUBLISHING in one conditional
    update, only if it's due and not a draft) before calling the network,
    so racing ticks, a re-run job or Publish now can't send it again;
  - an error the adapter marks retryable (`ProviderError`, meaning nothing
    was posted) returns it to PENDING and the job retries; after the last
    try the delivery is FAILED;
  - any other error fails the delivery at once (the network may have the
    post), and so does an interrupted send. Only a person can retry those.
- **Rate limits:** a provider may declare token buckets per network
  (`rateLimits()`, from that network's official docs: capacity and refill
  rate, per provider or per profile). Jobs take one token per call (a
  publish takes one plus one per file) from buckets stored in
  `rate_limit_buckets`, shared by every server; when one is empty the job
  waits exactly as long as needed. The Demo provider declares none.
- **Settings > System** (`/app/settings/system`, owners only): counts per
  status for the last 24 hours, when a job last finished (with a hint if
  none ever has), filters by status, and the job list (type, profile or
  post, status, attempts, updated, next try, result or error), newest
  first, 50 per page. **Retry** on a failed job queues it again with fresh
  attempts; for a publish job the delivery is made pending again (the
  dialog warns that an interrupted send may already be on the network).
  Retrying is audited.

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
- **Queues:** create, edit and delete, with name, description, linked teams
  (the doc's `associated_teams`) and "Assign new cases round-robin" (shown
  in the list as Round-robin On/Off). A queue that still has cases can't be
  deleted.
- **Audit log (owners only):** every change, newest first, 50 per page, with
  who, what and details. Times are in the workspace's time zone.
- **System (owners only):** background jobs; see Background jobs above.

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
- Background jobs: `job.retried` (with the job type, attempts and last
  error).
- Inbox: `message.replied` (with the reply's id), `message.liked`,
  `message.tagged` (with the tags), `message.untagged`,
  `message.completed`, `message.added_to_case` (with the case id) and
  `case.created` (with type, priority, queue, message count and any
  round-robin assignee).
- Cases: `case.updated` (each changed field, from → to), `case.assigned`
  (from → to), `case.tagged`, `case.untagged`, `case.commented` (comment
  id and length, not the text).
- Publishing: `post.created`, `post.updated` (with the action: draft,
  schedule or publish_now, profile and delivery counts, and any dropped
  profiles), `post.deleted`, `delivery.rescheduled` (from → to),
  `delivery.deleted`.

Labels for all of these are in `src/lib/audit/actions.ts`. Each change and its
audit entry are written in the same database transaction.

**Roles** (single source: `src/lib/auth/permissions.ts`):

| Permission                                                            | Viewer | Member | Admin | Owner |
| --------------------------------------------------------------------- | :----: | :----: | :---: | :---: |
| View the workspace                                                    |   ✓    |   ✓    |   ✓   |   ✓   |
| Publishing, inbox, cases, listening topics, media uploads and deletes |        |   ✓    |   ✓   |   ✓   |
| Settings (general, profiles, groups, tags, teams, queues), demo data  |        |        |   ✓   |   ✓   |
| Users (invite, change role, remove)                                   |        |        |   ✓   |   ✓   |
| Billing, delete workspace, audit log, System (background jobs)        |        |        |       |   ✓   |

Only an owner can grant OWNER, or act on an owner.

## 4. Pages / routes

| Route                                                   | Access                                 | What it shows                                                                                 |
| ------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------- |
| `/`                                                     | public                                 | Landing (app name, tagline, "Get started" and "Log in")                                       |
| `/signup`                                               | signed out                             | Sign-up form + Google; "Check your email" state; honours `?next=` (used by invitations)       |
| `/login`                                                | signed out                             | Log-in form + Google; honours `?next=` return URL                                             |
| `/forgot-password`                                      | public                                 | Request a password-reset email                                                                |
| `/reset-password`                                       | via email link                         | Set a new password (needs the recovery session from the link)                                 |
| `/auth/callback`                                        | route handler                          | Finishes Google sign-in and email links (`code` or `token_hash`)                              |
| `/onboarding`                                           | signed in                              | Create a workspace (`?new=1` to create another)                                               |
| `/invite/[token]`                                       | public                                 | Accept an invitation (see Users settings)                                                     |
| `/app`                                                  | member                                 | Dashboard; Load / Clear demo data (admin, owner)                                              |
| `/app/inbox`                                            | member (act: member and up)            | Shared inbox (`?message=<id>` opens one)                                                      |
| `/app/cases`                                            | member (change: member and up)         | Cases: views, filters and paging in the URL (the API's query parameters)                      |
| `/app/cases/[caseId]`                                   | member (change: member and up)         | One case: timeline, comment / reply, fields, assignees, tags, times                           |
| `/api/cases` (GET)                                      | member                                 | One page of cases: the doc's filters as query parameters, `{ data, paging?: { nextCursor } }` |
| `/app/reports`                                          | member                                 | Profile Performance (`?profiles=&from=&to=`)                                                  |
| `/app/reports/networks/[network]`                       | member                                 | One network's report (`x`, `facebook`, `instagram`, `linkedin`, `youtube`, `pinterest`, …)    |
| `/app/reports/posts`                                    | member                                 | Post Performance (`&tags=&postTypes=&categories=&columns=&sort=&page=`)                       |
| `/app/reports/tags`                                     | member                                 | Tag Performance                                                                               |
| `/api/analytics/profiles` (POST)                        | member                                 | Daily profile metrics in the doc's request/response style                                     |
| `/api/analytics/posts` (POST)                           | member                                 | Published posts with lifetime metrics in the doc's request/response style                     |
| `/app/listening`                                        | member                                 | Listening topics and the plan's topic limit                                                   |
| `/app/listening/new`, `/app/listening/[topicId]/edit`   | member and up                          | Topic builder                                                                                 |
| `/app/listening/[topicId]`                              | member                                 | Topic metrics (`?from=&to=&networks=&sentiments=&source=&reposts=1&q=&f=&dim=`)               |
| `/app/listening/[topicId]/messages`                     | member                                 | Topic messages (same filters, `&sort=&page=&limit=`)                                          |
| `/api/listening/topics` (GET)                           | member                                 | The workspace's topics in the doc's Customer Topics shape                                     |
| `/api/listening/topics/[topicId]/messages` (POST)       | member                                 | Topic messages in the doc's request/response style                                            |
| `/api/listening/topics/[topicId]/metrics` (POST)        | member                                 | Topic metrics by dimensions in the doc's request/response style                               |
| `/api/inbox/messages` (GET)                             | member                                 | One page of messages: the filters as query parameters, `{ data, paging?: { nextCursor } }`    |
| `/api/inbox/messages/[id]` (GET)                        | member                                 | One message for the detail pane, with what the user may do                                    |
| `/api/inbox/cases` (GET)                                | member                                 | Open cases a message can be added to                                                          |
| `/api/demo-media/[name]` (GET)                          | public                                 | Generated SVG pictures for demo messages (no workspace data)                                  |
| `/app/publishing`                                       | member (edit: member and up)           | Calendar (`?view=month\|week\|list&date=&profile=&group=&tag=&status=`)                       |
| `/app/publishing/new`, `/app/publishing/posts/[postId]` | member and up                          | Composer: new post, edit post                                                                 |
| `/app/publishing/sent`                                  | member                                 | Sent posts with lifetime metrics (`?before=` pages back)                                      |
| `/api/jobs/tick` (POST)                                 | `x-jobs-secret: JOBS_SECRET`           | Background jobs tick (Supabase Cron, every minute): queues due work, runs it after replying   |
| `/app/settings/system`                                  | owner                                  | Background jobs (`?status=QUEUED\|RUNNING\|SUCCEEDED\|FAILED&before=`), Retry                 |
| `/app/media`                                            | member (upload, delete: member and up) | Media library (`?q=`, `?type=`, `?limit=`)                                                    |
| `/app/settings`                                         | —                                      | Redirects to `/app/settings/general` (`next.config.ts`)                                       |
| `/app/settings/general`                                 | admin, owner                           | Workspace name and time zone                                                                  |
| `/app/settings/users`                                   | admin, owner                           | Members, invitations                                                                          |
| `/app/settings/profiles`                                | admin, owner                           | Social profiles: connect (demo), status, sync, disconnect, remove                             |
| `/app/settings/groups`                                  | admin, owner                           | Groups and their profiles                                                                     |
| `/app/settings/tags`                                    | admin, owner                           | Tags                                                                                          |
| `/app/settings/teams`                                   | admin, owner                           | Teams and their members                                                                       |
| `/app/settings/queues`                                  | admin, owner                           | Queues and their teams                                                                        |
| `/app/settings/audit-log`                               | owner                                  | Audit log (`?before=` pages back)                                                             |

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
`20261207090000_publishing_network_texts`, `20261208090000_background_jobs`
`20261208090100_jobs_tick_cron` (pg_cron, pg_net and the `jobs-tick`
cron job), `20261209090000_inbox_case_action` and
`20261209090100_inbox_realtime` (broadcast triggers on `messages` and the
`realtime.messages` policy), `20261210090000_cases` (case history,
queue round-robin), `20261211090000_premium_analytics`
(`Plan.premiumAnalytics`, on for PRO and AGENCY) and
`20261212090000_listening` (topic any/all mode, networks and last
collection; theme keywords; listening messages' connected profile,
distribution type and repost flag; the `COLLECT_LISTENING` job type) are
applied to Supabase.

- **43 tables** in 11 areas: tenancy (users, workspaces, memberships,
  invitations),
  organisation (groups, teams, team members, queues, tags), social profiles, media,
  publishing (posts, target profiles, ordered media, tags, per-network
  texts, deliveries),
  inbox (messages, actions, tags), cases (assignees, messages, tags,
  comments, history events), analytics (daily profile metrics, lifetime post metrics),
  listening (topics, theme groups, themes, listening messages) and billing
  (plans, prices, subscriptions, billing profiles), plus an audit log and
  background jobs (jobs, rate-limit buckets).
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
  until real values are set. `premiumAnalytics` is on for PRO and AGENCY.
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
  media, publishing, inbox, cases, analytics.
  - **System queries** used only by the background-jobs tick work across
    workspaces and are marked "SYSTEM" in the code: due deliveries
    (`findDueDeliveries`), claiming and finishing jobs, queueing them,
    listing connected profiles and workspace ids, failing interrupted
    deliveries and deleting old jobs. They return ids with their workspace
    id, and each job then runs inside its own workspace with the usual
    scoped functions. The Settings > System page uses workspace-scoped
    functions only.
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
  - metrics using only the doc's metric keys for that network: plain
    counts, plus the follower demographics (`followers_by_*`) in the app's
    breakdown format `{ bucket: count }` (countries as ISO codes, cities
    as "City, CC", age and gender as "F.25-34", job functions and
    seniorities by name). Other breakdowns, rates and durations have no
    value format in the doc, so they're left out. None for networks the
    doc has no metrics for;
  - publishing returns a matching message, which the publishing service
    stores while marking the delivery PUBLISHED.

| Capability             | Networks                                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Publish, upload media  | The doc's publishing list: Instagram, Facebook, Threads, X, LinkedIn, YouTube, TikTok, Pinterest, Google My Business            |
| Inbox (fetch messages) | All 13                                                                                                                          |
| Reply                  | Networks whose Post Types table has a DM, comment or reply type: all except Pinterest and Bluesky                               |
| Like                   | None, until a network's official docs say otherwise (the inbox hides Like)                                                      |
| Profile metrics        | X, Facebook, Instagram, LinkedIn, YouTube, Pinterest, Threads, TikTok (the doc has none for Bluesky, GMB, WhatsApp, app stores) |
| Post metrics           | The same plus Bluesky                                                                                                           |
| Token refresh          | None (demo profiles have no tokens)                                                                                             |
| Rate limits            | None (the Demo provider declares no `rateLimits`)                                                                               |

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
  Facebook videos. It only claims deliveries that are due. A
  `ProviderError` with `retryable: true` puts the delivery back to PENDING
  for a retry. Background jobs read media with `SUPABASE_SECRET_KEY`
  (Publish now uses the user's session).
- **Adapter contract additions (Part 9):** `ProviderMessage` now carries
  `fromProfilePicture` (the doc's `from.profile_picture`) and
  `visualMedia` (`visual_media`, entries `{ mediaUrl, mediaType }` from the
  doc's example keys `media_url` / `media_type`; stored with the doc's
  keys). Demo messages get generated pictures served by
  `/api/demo-media/…`, only on networks the doc lists for each field; some
  demo DMs carry a photo with no URL, as the doc warns.
- **Adapter contract additions (Part 8):** optional `rateLimits(network)`
  (token buckets from the network's official docs) and `ProviderError`
  (`retryable`, `retryAfterMs`) to say whether a failed call may be
  retried.
- **Listening source** (`src/providers/listening/`, Part 12): the
  `ListeningSource` interface (`collect(request)` with the topic's
  keywords, any/all, exclusions, networks, connected profiles and period)
  returns messages with the doc's Listening Message Fields.
  `getListeningSource()` returns the **Demo source** only: seeded, realistic
  authors and posts on the doc's listening networks, filling only the
  fields the doc lists per network, Bluesky reposts, posts from the
  workspace's connected profiles, and some messages with excluded words so
  the topic query has something to drop. A real source is written only
  once its official docs are supplied.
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

| Area             | What exists                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Where                                                                                                       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Framework        | Next.js 16 App Router, TypeScript strict                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `src/app`                                                                                                   |
| UI               | Tailwind CSS v4, shadcn/ui (sidebar, sheet, dialog, alert-dialog, dropdown-menu, table, badge, avatar, checkbox, textarea, tooltip, sonner toasts, card, field, input, native-select, …); next-themes for dark mode                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `src/components/ui`, `src/components/providers`                                                             |
| App shell        | Sidebar + top bar; navigation config                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `src/app/app/layout.tsx`, `src/components/app`, `src/config/navigation.ts`                                  |
| Email            | `sendEmail()` stub (no provider yet, `TODO(email)`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `src/server/email/send-email.ts`                                                                            |
| Branding         | App name, description, colours (light/dark), logo path                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `src/config/brand.ts`, `public/brand/`                                                                      |
| Auth / Supabase  | Browser, server and proxy clients; session refresh + route protection; auth Server Actions; callback route; Realtime private channels (inbox)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `src/lib/supabase/*`, `src/proxy.ts`, `src/app/(auth)`, `src/app/auth/callback`                             |
| Database         | Prisma 7 client via pooled connection; CLI via direct connection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `src/server/db.ts`, `prisma7.config.ts`                                                                     |
| Schema / seed    | 43-table schema, migrations, plan seed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `prisma/`, `src/config/plans.ts`                                                                            |
| Metrics          | Per-network metric catalog generated from the reference doc; the doc's calculated formulas, period aggregation, doc-style analytics query service, Recharts charts, CSV and jsPDF export                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `src/lib/metrics/catalog.ts`, `scripts/`                                                                    |
| Env validation   | Zod-validated public and server env                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `src/lib/env.ts`, `src/server/env.ts`                                                                       |
| Media storage    | Private bucket + policies (`npm run storage:setup`), byte sniffing for the 21 doc types, browser upload (single request or TUS), safe URL download, signed preview URLs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `scripts/setup-storage.ts`, `src/lib/media`, `src/server/services/media`, `src/components/media`            |
| Client data      | TanStack Query provider; inbox list (infinite query) and detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `src/components/providers/app-providers.tsx`                                                                |
| Dates            | UTC storage, display in user time zone, wall-clock input → UTC                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `src/lib/dates.ts`                                                                                          |
| Forms/validation | React Hook Form + Zod; the same schema validates on the client and in the Server Action                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `src/lib/auth/schemas.ts`, `src/lib/settings/schemas.ts`, `src/components/forms`, `src/components/settings` |
| Tests            | Vitest unit tests (analytics formulas for every network, analytics requests and limits, CSV export, roles, permission matrix, schemas, invitations, audit formatting, navigation, encryption, provider tables vs the doc, Demo provider, media types vs the doc, byte sniffing, URL download guard, rounding, fan-out, monthly counting across time zones, composer limits, backoff, token bucket, job keys, jobs secret and tick route, inbox filters and activity metadata, listening (doc tables, filter parser, requests, topic matching, Demo source, SQL), message fields vs the doc, demo media, case time-field rules, round-robin, case filters and values vs the doc); Playwright smoke, auth, workspace-admin, profiles, media, publishing, background-jobs, inbox (including a live Realtime update), cases and listening tests (test accounts auto-deleted); live-DB isolation, settings-service, profile, media (including the storage policies), publishing (fan-out, rounding, same-group rule, dropped profiles, monthly limit) cases tests (time-field rules on real rows, history, round-robin, sent and received replies joining a case, filters and paging, isolation), inbox tests (filters, cursor paging with ties, reply/like/tag/complete/case actions, the realtime broadcast and who may receive it, workspace isolation) listening tests (collection, every operator, data source, reposts, metric totals, dimensions, topic limit, recollect and retheme, isolation) and jobs tests (SKIP LOCKED claiming, backoff, max attempts, rate limits, never publishing twice, cleanup, token refresh, retry) | `tests/unit`, `tests/e2e`, `tests/db`                                                                       |

## 9. Environment variables

Part 5 adds `ENCRYPTION_KEY`, optional until a real network stores tokens.
Part 6 adds `SUPABASE_STORAGE_BUCKET` (required) and `MEDIA_MAX_FILE_SIZE_MB`
(read only by `npm run storage:setup`). Part 8 adds `JOBS_SECRET` (replacing
Part 7's `CRON_SECRET` and `/api/cron/publish-due`), `JOBS_TICK_URL` and
`JOBS_DEV_URL` (scripts only) and `SUPABASE_SECRET_KEY` (optional). Empty
optional values (`KEY=`) count as unset. The Supabase dashboard settings auth needs
(redirect URLs, Google provider, password length) are in `README.md`, step 4.

| Variable                               | Used by                             | Purpose                                                                                           |
| -------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`             | browser + server                    | Supabase project URL                                                                              |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser + server                    | Supabase publishable (client) key                                                                 |
| `DATABASE_URL`                         | app, seed, test:db                  | Pooled Postgres connection (6543)                                                                 |
| `DIRECT_URL`                           | Prisma CLI                          | Direct Postgres connection (5432)                                                                 |
| `ENCRYPTION_KEY` (optional for now)    | server                              | 32-byte base64 key encrypting stored network tokens (AES-256-GCM)                                 |
| `SUPABASE_STORAGE_BUCKET`              | server, setup                       | This environment's private media bucket, e.g. `media-development`                                 |
| `MEDIA_MAX_FILE_SIZE_MB`               | storage:setup                       | Bucket's per-file limit; can't exceed the project's global limit                                  |
| `JOBS_SECRET` (optional)               | `/api/jobs/*`, jobs:setup, jobs:dev | 32+ character secret Supabase Cron sends as `x-jobs-secret`; unset = jobs routes refuse all calls |
| `JOBS_TICK_URL`                        | jobs:setup                          | Public https URL of `/api/jobs/tick` stored in Vault for the cron job                             |
| `JOBS_DEV_URL` (optional)              | jobs:dev                            | Local tick URL (default `http://localhost:3000/api/jobs/tick`)                                    |
| `SUPABASE_SECRET_KEY` (optional)       | background jobs                     | Server-only secret key: read media to publish it, delete orphaned uploads                         |
| `PLAYWRIGHT_PORT` (optional)           | e2e tests                           | Port for the test dev server                                                                      |
| `PLAYWRIGHT_BASE_URL` (optional)       | e2e tests                           | Test an already running deployment                                                                |
| `E2E_EMAIL_DOMAIN` (optional)          | e2e tests                           | Domain for throwaway test accounts (default `example.com`)                                        |

## 10. Reference specification summary

What `docs/reference/sprout-api-documentation.txt` defines (to be modelled in
later parts, without copying its branding):

- **Entities:** customer (→ our workspace), profile (a connected social
  account, with `network_type`, `name`, `native_name`, `native_id`, groups),
  group, tag (`LABEL` / `CAMPAIGN`, active/archived, group-scoped), user,
  team, case queue, listening topic (themes, theme groups).
- **Listening:** the Customer Topics endpoint, Listening Message Fields
  per network, the 14 Topic Metrics, 11 dimensions, the filter operators,
  filtering by data source, and scaling metrics with Bluesky reposts
  (all used in Part 12).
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
- **Cases:** type, priority, status, queue, assignees, tags, linked messages
  (anchor, direction), the created / updated / latest activity / last
  closed times and their definitions, the filters, sort and next-page
  paging.

## 11. Known gaps

- **Demographic value format is the app's own.** The doc names the
  `followers_by_*` metrics but not their values; real adapters must map
  into `{ bucket: count }` (`MetricBreakdown`).
- **Listening has only the Demo source.** No real listening data source is
  connected; each needs its official docs first.
- **Listening dates without a time mean midnight** (the doc's literal
  reading), unlike Reports, where an end date includes the whole day. The
  Listening pages send the day after the last one with `...` so whole days
  are included.
- **Listening topics are recollected from scratch** when their query
  changes (the last 30 days).
- **Demo follower counts and net follower growth** are generated
  separately, so they don't always add up.
- **Reports read at most 10,000 posts** (the doc's cap) and sort them in
  memory; Post and Tag Performance say when more matched.
- **Other `posts_sent_by_*` breakdowns, rates and durations** aren't
  generated by the demo or added up in reports (the doc gives no format
  or way to combine them).

- **Abandoned uploads** (files in storage with no library entry) are deleted
  by the daily CLEANUP job only when `SUPABASE_SECRET_KEY` is set;
  otherwise the job says it skipped them.
- **Deleting storage files outside the app** needs the Storage API (deleting
  rows in SQL leaves the bytes). Workspace deletion doesn't exist yet; when
  it does, it must remove the workspace's folder through the Storage API.
- **Files over 50 MiB** can't be uploaded on the current (Free) Supabase
  plan; the resumable path is in place for a higher limit but has only been
  checked against Supabase's responses, not with a real large upload.
- **The tick isn't pointed at a deployment yet.** The cron job runs every
  minute but does nothing until `npm run jobs:setup` stores the deployed
  `/api/jobs/tick` URL and `JOBS_SECRET` in Vault, and the app has the same
  `JOBS_SECRET`. One database has one cron job, so it calls one deployment.
  Vercel Deployment Protection, if on, must let these calls through.
- **Background sends and media bytes** need `SUPABASE_SECRET_KEY`; without
  it a scheduled post with files that a real adapter must upload fails
  with a clear reason (the Demo provider never reads the bytes).
- **Rate limits** are enforced only in background jobs, not on "Sync" or
  "Publish now" clicks.
- **pg_net** sends the secret header from the database: Supabase notes that
  any role that can log in to the database can read it while a request is
  queued.
- **Live updates need a Realtime connection that day:** Supabase creates
  each day's `realtime.messages` partition when a Realtime client
  connects. A broadcast before that only logs a warning (the message is
  still stored), and nobody is listening then anyway.
- **Realtime "Allow public access"** can stay on: the inbox uses private
  channels only, which always check the policy. Turning it off (Realtime
  settings) is optional hardening.
- **Case direction for messages added by hand** (Create case / Add to
  case) is "sent" only for messages sent or published from the app,
  because a message's `sentByProfile` isn't stored. Replies synced into a
  case use the provider's flag.
- **Cases don't update live**; the case page and list show changes after
  a reload or your own action.
- **Sorting by updated time while cases change** can move a case between
  pages (the doc's cursor works the same way).
- **Rate limits** don't apply to inbox replies and likes (user clicks),
  only to background jobs.
- **No automated rules other than round-robin** (the doc's `created_by` /
  `assigned_by` can be automated rules; only the queue rule exists).
