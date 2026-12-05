/**
 * Points Supabase Cron at this deployment: stores the tick URL and the
 * shared secret in Supabase Vault, where the `jobs-tick` cron job (created
 * by the 20261208090100_jobs_tick_cron migration) reads them every minute.
 * Idempotent: run it again after changing either value.
 *
 *   npm run jobs:setup
 *
 * Reads DIRECT_URL, JOBS_TICK_URL and JOBS_SECRET from .env.local (or the
 * environment). JOBS_SECRET must be the same value the deployed app has.
 * Uses vault.create_secret / vault.update_secret, as in Supabase's Vault
 * guide (https://supabase.com/docs/guides/database/vault).
 *
 * One database runs one cron job, so it calls one URL: run this for the
 * deployment that should send posts (usually production).
 */
import { config } from "dotenv";
import pg from "pg";

config({ path: [".env.local", ".env"], quiet: true });

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} is not set. See .env.example.`);
    process.exit(1);
  }
  return value;
}

async function upsertSecret(
  client: pg.Client,
  name: string,
  value: string,
  description: string,
) {
  const existing = await client.query<{ id: string }>(
    "select id from vault.secrets where name = $1",
    [name],
  );
  if (existing.rows[0]) {
    await client.query("select vault.update_secret($1, $2, $3, $4)", [
      existing.rows[0].id,
      value,
      name,
      description,
    ]);
    return "updated";
  }
  await client.query("select vault.create_secret($1, $2, $3)", [
    value,
    name,
    description,
  ]);
  return "created";
}

async function main() {
  const url = new URL(required("JOBS_TICK_URL"));
  const secret = required("JOBS_SECRET");
  if (secret.length < 32) {
    console.error("JOBS_SECRET must be at least 32 characters.");
    process.exit(1);
  }
  if (
    url.protocol !== "https:" ||
    ["localhost", "127.0.0.1"].includes(url.hostname)
  ) {
    console.error(
      "JOBS_TICK_URL must be a public https URL: Supabase can't reach your computer. Locally, run `npm run jobs:dev` instead.",
    );
    process.exit(1);
  }
  if (!url.pathname.endsWith("/api/jobs/tick")) {
    console.error("JOBS_TICK_URL must end with /api/jobs/tick.");
    process.exit(1);
  }

  const client = new pg.Client({ connectionString: required("DIRECT_URL") });
  await client.connect();
  try {
    const a = await upsertSecret(
      client,
      "jobs_tick_url",
      url.toString(),
      "URL Supabase Cron calls every minute",
    );
    const b = await upsertSecret(
      client,
      "jobs_secret",
      secret,
      "Sent as x-jobs-secret to /api/jobs/tick",
    );
    const job = await client.query(
      "select schedule, active from cron.job where jobname = 'jobs-tick'",
    );
    console.log(`Vault: jobs_tick_url ${a}, jobs_secret ${b}.`);
    if (!job.rows[0]) {
      console.error(
        "The jobs-tick cron job is missing: run `npm run db:deploy`.",
      );
      process.exit(1);
    }
    console.log(
      `Cron job jobs-tick: "${job.rows[0].schedule}", ${job.rows[0].active ? "active" : "INACTIVE"}. It calls ${url} from the next minute.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
