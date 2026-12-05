/**
 * Local stand-in for Supabase Cron: calls the dev server's /api/jobs/tick
 * every minute with the x-jobs-secret header (Supabase can't reach
 * localhost). Run it next to `npm run dev`:
 *
 *   npm run jobs:dev            # every minute
 *   npm run jobs:dev -- --once  # one tick, then exit
 *
 * Reads JOBS_SECRET (and optionally JOBS_DEV_URL, default
 * http://localhost:3000/api/jobs/tick) from .env.local.
 */
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });

const url = process.env.JOBS_DEV_URL || "http://localhost:3000/api/jobs/tick";
const secret = process.env.JOBS_SECRET;
if (!secret) {
  console.error("JOBS_SECRET is not set in .env.local. See .env.example.");
  process.exit(1);
}

async function tick() {
  const started = new Date();
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "x-jobs-secret": secret!, "Content-Type": "application/json" },
      body: JSON.stringify({ at: started.toISOString() }),
    });
    console.log(
      `${started.toISOString()} ${response.status} ${await response.text()}`,
    );
  } catch (error) {
    console.error(`${started.toISOString()} tick failed:`, error);
  }
}

await tick();
if (!process.argv.includes("--once")) {
  // On the minute, like the cron job.
  setTimeout(
    () => {
      void tick();
      setInterval(() => void tick(), 60_000);
    },
    60_000 - (Date.now() % 60_000),
  );
}
