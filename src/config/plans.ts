/**
 * Plan catalogue — the single place plan names, limits and prices are defined.
 * `prisma/seed.ts` upserts these rows into the `plans` / `plan_prices` tables.
 *
 * TODO(owner): ALL VALUES BELOW ARE PLACEHOLDERS. Neither the reference doc
 * nor the build prompts define plans. Replace names, limits and prices with
 * real values, then run `npm run db:seed` again (it updates existing plans).
 *
 * - Limits: `null` means unlimited.
 * - Prices are in MINOR units: paise for INR (₹1 = 100), cents for USD ($1 = 100).
 */

export const PLANS_ARE_PLACEHOLDERS = true;

export type PlanCurrency = "INR" | "USD";
export type PlanInterval = "MONTHLY" | "YEARLY";

export interface PlanDefinition {
  code: string;
  name: string;
  limits: {
    maxProfiles: number | null;
    maxUsers: number | null;
    maxScheduledPostsPerMonth: number | null;
    maxTopics: number | null;
  };
  /** Shows the metrics the doc marks "Premium Analytics Required". */
  premiumAnalytics: boolean;
  /** prices[currency][interval] in minor units. */
  prices: Record<PlanCurrency, Record<PlanInterval, number>>;
}

const UNLIMITED = {
  maxProfiles: null,
  maxUsers: null,
  maxScheduledPostsPerMonth: null,
  maxTopics: null,
};

const FREE_OF_CHARGE: PlanDefinition["prices"] = {
  INR: { MONTHLY: 0, YEARLY: 0 },
  USD: { MONTHLY: 0, YEARLY: 0 },
};

export const PLANS: readonly PlanDefinition[] = [
  {
    code: "FREE",
    name: "Free",
    limits: UNLIMITED,
    premiumAnalytics: false,
    prices: FREE_OF_CHARGE,
  },
  {
    code: "STARTER",
    name: "Starter",
    limits: UNLIMITED,
    premiumAnalytics: false,
    prices: FREE_OF_CHARGE,
  },
  {
    code: "PRO",
    name: "Pro",
    limits: UNLIMITED,
    premiumAnalytics: true,
    prices: FREE_OF_CHARGE,
  },
  {
    code: "AGENCY",
    name: "Agency",
    limits: UNLIMITED,
    premiumAnalytics: true,
    prices: FREE_OF_CHARGE,
  },
];

/** Plan assigned to new workspaces. Must be one of the codes above. */
export const DEFAULT_PLAN_CODE = "FREE";

/** Length of the free trial a new workspace starts with (Part 3 prompt). */
export const TRIAL_DAYS = 14;
