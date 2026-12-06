/**
 * Seeds reference data. Currently: Plans and their prices ONLY.
 * Run with `npm run db:seed` (Prisma 7 runs seeds only when asked).
 * Safe to run repeatedly: plans are upserted by `code`.
 *
 * Setup per Prisma's v7 seeding guide: own PrismaClient with the pg adapter
 * (src/server/db.ts is not used because it is marked "server-only").
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "dotenv";

import { PLANS, PLANS_ARE_PLACEHOLDERS } from "../src/config/plans";
import { PrismaClient } from "../src/generated/prisma/client";

config({ path: [".env.local", ".env"], quiet: true });

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Fill in .env.local first.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

async function main() {
  for (const plan of PLANS) {
    const saved = await prisma.plan.upsert({
      where: { code: plan.code },
      create: {
        code: plan.code,
        name: plan.name,
        ...plan.limits,
        premiumAnalytics: plan.premiumAnalytics,
      },
      update: {
        name: plan.name,
        ...plan.limits,
        premiumAnalytics: plan.premiumAnalytics,
      },
    });

    for (const [currency, byInterval] of Object.entries(plan.prices)) {
      for (const [interval, amountMinor] of Object.entries(byInterval)) {
        const key = {
          planId: saved.id,
          currency: currency as "INR" | "USD",
          interval: interval as "MONTHLY" | "YEARLY",
        };
        await prisma.planPrice.upsert({
          where: { planId_currency_interval: key },
          create: { ...key, amountMinor },
          update: { amountMinor },
        });
      }
    }
    console.log(`Seeded plan ${plan.code} (${plan.name})`);
  }

  if (PLANS_ARE_PLACEHOLDERS) {
    console.warn(
      "WARNING: plans are placeholders (price 0, no limits). Edit src/config/plans.ts.",
    );
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
