-- AlterTable
ALTER TABLE "plans" ADD COLUMN     "premiumAnalytics" BOOLEAN NOT NULL DEFAULT false;


-- The plans that include premium analytics (src/config/plans.ts; the seed
-- keeps them in step).
UPDATE "plans" SET "premiumAnalytics" = true WHERE "code" IN ('PRO', 'AGENCY');
