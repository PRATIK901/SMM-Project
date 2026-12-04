# CLAUDE.md — project rules for every session

@AGENTS.md

## What this project is

A production-ready, multi-tenant social media management SaaS (placeholder name
**Socialdesk**). It is fully standalone: it must NOT call Sprout Social's API and
must NOT use Sprout's name, logo, colours or copy anywhere in the product.

`docs/reference/sprout-api-documentation.txt` is Sprout's public API
documentation. Use it ONLY as a product and data-model specification (entity
names, fields, post types, metric keys and formulas, media rules, filter
syntax). Never copy its branding or wording into the UI.

## Ground rules (apply to every task)

1. **Do not guess.** If something is not in the reference doc, in this repo, or
   in the official docs of the library or service involved, stop and ask the
   user. Before using any library or platform feature, check its current
   official documentation for the installed version (for Next.js, read
   `node_modules/next/dist/docs/` — see AGENTS.md).
2. **Never invent social network API endpoints, scopes, fields or limits.** All
   network access goes through the provider adapter layer in `src/providers/`.
   Until a network's official docs are provided, only the Demo provider exists.
3. **Use the current stable versions of every package.** Do not pin versions
   from memory; install with the package manager and use what it resolves. If
   a package's `latest` tag is a pre-release, use the newest stable release and
   say so.
4. **Secrets only in environment variables.** Never commit `.env*` files (only
   `.env.example`). Keep `.env.example` up to date with every variable and a
   one-line comment for each.
5. **Every database query that touches tenant data must be scoped to the
   current workspace.** Data access lives in `src/server/repositories/`, and
   every repository function takes a `workspaceId`. Add tests proving
   cross-workspace reads and writes are impossible.
6. **Brand in one place.** App name, colours and logo path live only in
   `src/config/brand.ts`. Never hard-code the app name or colour values
   elsewhere; use the Tailwind/shadcn tokens (`bg-primary`, `text-muted-foreground`, …).
7. **After each part:** run `npm run lint`, `npm run typecheck`,
   `npm run format:check` and `npm test` (plus `npm run test:e2e` when UI
   changed), fix failures, then give the user a short summary of what changed
   and how to test it in the browser.
8. **Keep `docs/SAAS-OVERVIEW.md` current.** After each part, update it with
   what now exists in the product (features, data model, routes, providers,
   env vars) so it always describes the app as it is.

## Stack (see package.json for exact versions)

- Next.js 16 App Router, TypeScript strict, Tailwind CSS v4, shadcn/ui.
  Next.js 16 renamed `middleware.ts` to **`proxy.ts`** (`src/proxy.ts`).
- Supabase (`@supabase/supabase-js`, `@supabase/ssr`) for auth. Clients:
  `src/lib/supabase/client.ts` (browser), `src/lib/supabase/server.ts`
  (server), `src/lib/supabase/proxy.ts` (session refresh in the proxy).
  Use `supabase.auth.getClaims()` to protect pages, never `getSession()` on the server.
- Prisma ORM **7** (driver adapter `@prisma/adapter-pg`) on Supabase Postgres.
  The app uses the pooled `DATABASE_URL`; the CLI uses `DIRECT_URL` via
  `prisma7.config.ts`. Generated client: `src/generated/prisma` (git-ignored).
  Prisma 8 is still a release candidate — do not upgrade until it is stable.
- Zod (v4) validation, React Hook Form, TanStack Query, date-fns + date-fns-tz.
- Vitest (`tests/unit`) and Playwright (`tests/e2e`). ESLint + Prettier.

## Conventions

- `src/app` routes · `src/components` UI (`ui/` is shadcn-generated) ·
  `src/lib` shared code safe for client and server · `src/server` server-only
  code (services, repositories, db, env) — every file there imports
  `"server-only"` · `src/providers` social network adapters · `src/config`
  configuration · `prisma/` schema and migrations · `tests/` unit and e2e.
- Times are stored in UTC and shown in the user's time zone. Use the helpers
  in `src/lib/dates.ts`.
- Environment variables are read through `src/lib/env.ts` (public) and
  `src/server/env.ts` (server-only), both validated with Zod.
