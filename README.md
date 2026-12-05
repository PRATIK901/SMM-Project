# Socialdesk

Multi-tenant social media management SaaS (placeholder name, set in
`src/config/brand.ts`). See **[docs/SAAS-OVERVIEW.md](docs/SAAS-OVERVIEW.md)**
for what the product currently contains and **[CLAUDE.md](CLAUDE.md)** for the
project rules.

## Stack

Next.js 16 (App Router) · TypeScript (strict) · Tailwind CSS v4 · shadcn/ui ·
Supabase (auth, `@supabase/ssr`) · Prisma 7 on Supabase Postgres · Zod ·
React Hook Form · TanStack Query · date-fns / date-fns-tz · Vitest · Playwright ·
ESLint · Prettier.

## Requirements

- Node.js **22.13+** or **24+** (`node --version`)
- npm 10+
- A Supabase project (free tier is fine)

## Setup

1. **Install dependencies.** This also generates the Prisma client.

   ```bash
   npm install
   ```

2. **Create your local env file.**

   ```bash
   cp .env.example .env.local
   ```

   Fill in `.env.local` from your Supabase dashboard:

   | Variable                               | Where to find it                                                                         |
   | -------------------------------------- | ---------------------------------------------------------------------------------------- |
   | `NEXT_PUBLIC_SUPABASE_URL`             | Project Settings → API → Project URL                                                     |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → Publishable key                                            |
   | `DATABASE_URL`                         | **Connect** → Transaction pooler (port **6543**). Add `?pgbouncer=true`                  |
   | `DIRECT_URL`                           | **Connect** → Session pooler or Direct connection (port **5432**)                        |
   | `ENCRYPTION_KEY` (optional for now)    | Generate it (below). Encrypts stored social network tokens                               |
   | `SUPABASE_STORAGE_BUCKET`              | Your choice, one per environment, e.g. `media-development`                               |
   | `MEDIA_MAX_FILE_SIZE_MB`               | Storage → Settings → global file size limit (Free plan: 50)                              |
   | `JOBS_SECRET` (optional)               | Generate one (32+ characters); turns on the background jobs tick (see Background jobs)   |
   | `JOBS_TICK_URL`                        | `https://<your-domain>/api/jobs/tick`; read only by `npm run jobs:setup`                 |
   | `JOBS_DEV_URL` (optional)              | Local tick URL for `npm run jobs:dev` (default `http://localhost:3000/api/jobs/tick`)    |
   | `SUPABASE_SECRET_KEY` (optional)       | Project Settings → API Keys → Secret key. Server only; lets jobs read and clean up media |

   Put your database password into both connection strings. Generate
   `ENCRYPTION_KEY` with
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
   Keep it secret and never change it once real profiles are connected: the
   stored tokens can only be decrypted with the same key.

3. **Apply database migrations and seed the plans.**

   ```bash
   npm run db:deploy
   npm run db:seed
   ```

   The plans in `src/config/plans.ts` are placeholders. Edit them, then run
   `npm run db:seed` again (it updates existing plans).

   Then create the private media bucket and its storage policies (safe to
   run again, e.g. after changing `MEDIA_MAX_FILE_SIZE_MB`):

   ```bash
   npm run storage:setup
   ```

   `MEDIA_MAX_FILE_SIZE_MB` can't be higher than the project's global file
   size limit (Dashboard → Storage → Settings). Supabase's docs: Free
   projects are capped at 50 MB; Pro and up can raise it. This project was
   measured at exactly 50 MiB (52,428,800 bytes).

4. **Configure Supabase Auth** (Dashboard → Authentication).

   - **URL Configuration:** set **Site URL** to `http://localhost:3000` and add
     `http://localhost:3000/auth/callback` to **Redirect URLs** (add your
     production URL and `https://<your-domain>/auth/callback` when you deploy).
     Supabase only sends users back to URLs on this list.
   - **Providers → Email:** set the minimum password length to **8** (the app
     enforces 8 as well). "Confirm email" can be on or off; the app handles
     both.
   - **Providers → Google** (optional, for "Continue with Google"): create an
     OAuth client in Google Cloud (Web application). Under _Authorized redirect
     URIs_ add the callback URL shown on Supabase's Google provider page
     (`https://<project-ref>.supabase.co/auth/v1/callback`), then paste the
     client ID and secret into Supabase.
   - **Email templates (optional):** the default templates work if users open
     links in the same browser. For links that work in any browser, point the
     "Confirm signup" and "Reset password" templates at
     `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&next=/onboarding`
     and
     `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`.

5. **Install Playwright's browser** (once, for e2e tests).

   ```bash
   npx playwright install chromium
   ```

6. **Run the app.**

   ```bash
   npm run dev
   ```

   Open http://localhost:3000.

### Social networks (demo only)

No real network is connected yet: every network uses the **Demo** provider
(realistic sample data, no network calls). In the app, use Settings →
Profiles → "Connect a profile" → "Add demo profile", or "Load demo data" on
Home. A real network is added only once its official API documentation is
supplied; see `src/providers/README.md`.

### Media library

Files live in the private bucket named by `SUPABASE_STORAGE_BUCKET`, at
`<workspaceId>/<mediaId>`. Storage policies let only that workspace's members
read them and only members and up upload or delete. Accepted types are the 21
in the reference doc's supported media types table, checked by the file's
bytes. Up to 50 MiB uploads in one request; larger files use Supabase's
resumable upload once the bucket limit allows them.

### Background jobs (sending scheduled posts, syncs, cleanup)

Supabase Cron calls `POST /api/jobs/tick` every minute; the app then runs
whatever is due (publishing, profile syncs, token refresh, cleanup). Vercel
Cron isn't used: the Hobby plan runs crons once a day.

The database side is already done by the migrations (`npm run db:deploy`):
they enable `pg_cron` and `pg_net` and create the `jobs-tick` cron job. It
does nothing until it knows where to call. For each deployment that should
send posts:

1. Generate a secret (32+ characters):
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
2. Set `JOBS_SECRET` to it in the deployment's environment variables
   (Vercel → Project → Settings → Environment Variables), and redeploy.
3. Locally, put the same `JOBS_SECRET` and
   `JOBS_TICK_URL=https://<your-domain>/api/jobs/tick` in `.env.local`, then
   run `npm run jobs:setup`. It stores both in Supabase Vault (or add them by
   hand in the dashboard: Project Settings → Vault, names `jobs_tick_url` and
   `jobs_secret`).
4. Optional: set `SUPABASE_SECRET_KEY` (Settings → API Keys → secret key) in
   the deployment so jobs can read media files to publish them and delete
   abandoned uploads.
5. Check it: Settings → System (owners) shows jobs finishing every few
   minutes. Supabase's dashboard (Integrations → Cron) shows each run.

If Vercel Deployment Protection is on, the calls from Supabase are blocked:
allow them (for example with a protection bypass) or turn it off for
production. One database has one cron job, so it calls one deployment.

During development Supabase can't reach your computer: run
`npm run jobs:dev` next to `npm run dev` (needs `JOBS_SECRET` in
`.env.local`). `npm run jobs:dev -- --once` runs a single tick.

### Live inbox updates (Supabase Realtime)

Nothing to set up: `npm run db:deploy` adds the database triggers that
broadcast inbox changes and the policy that lets only a workspace's members
receive them (private channels). Optional hardening: in the Supabase
dashboard, Realtime → Settings, turn off **Allow public access** so only
private channels can be joined; the app works either way.

### Email (not set up yet)

The app sends no email of its own yet. Invitations show a link to copy
(Settings → Users). To add an email provider, implement `sendEmail()` in
`src/server/email/send-email.ts` (marked `TODO(email)`) and add its key to
`src/server/env.ts` and `.env.example`. Supabase still sends its own auth
emails (confirmation, password reset).

## Scripts

| Command                    | What it does                                         |
| -------------------------- | ---------------------------------------------------- |
| `npm run dev`              | Start the dev server                                 |
| `npm run build`            | Production build                                     |
| `npm start`                | Run the production build                             |
| `npm run lint`             | ESLint                                               |
| `npm run typecheck`        | Generate Next.js route types, then TypeScript        |
| `npm run format`           | Format everything with Prettier                      |
| `npm run format:check`     | Check formatting                                     |
| `npm test`                 | Unit tests (Vitest)                                  |
| `npm run test:e2e`         | End-to-end tests (Playwright, starts a dev server)   |
| `npm run check`            | lint + typecheck + format check + unit tests         |
| `npm run db:generate`      | Regenerate the Prisma client                         |
| `npm run db:migrate`       | Create/apply a migration in development              |
| `npm run db:deploy`        | Apply migrations in production                       |
| `npm run db:studio`        | Open Prisma Studio                                   |
| `npm run db:seed`          | Upsert the plans from `src/config/plans.ts`          |
| `npm run test:db`          | Tenant-isolation tests on the live DB (rolled back)  |
| `npm run metrics:generate` | Regenerate the metric catalog from the reference doc |
| `npm run storage:setup`    | Create/update the media bucket and storage policies  |
| `npm run jobs:setup`       | Point Supabase Cron at a deployment (Vault secrets)  |
| `npm run jobs:dev`         | Call the local tick every minute (development)       |

## Folder structure

```
src/
  app/            routes (App Router)
  components/     UI components (ui/ = shadcn/ui)
  config/         brand.ts: app name, colours, logo
  lib/            shared code (env, dates, Supabase clients, query client)
  server/         server-only code: db, env, services/, repositories/
  providers/      social network adapters: interface, registry, Demo provider, placeholders
  proxy.ts        Next.js 16 proxy (formerly middleware): Supabase session refresh
scripts/          metric catalog generator, storage bucket setup
prisma/           schema.prisma and migrations
prisma7.config.ts Prisma CLI config (uses DIRECT_URL)
tests/unit        Vitest
tests/e2e         Playwright
docs/             product overview and reference spec
```
