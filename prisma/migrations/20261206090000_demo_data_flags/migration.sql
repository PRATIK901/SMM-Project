-- Part 5: mark what "Load demo data" creates, so "Clear demo data" removes only that.

-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "demoData" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "social_profiles" ADD COLUMN     "demoData" BOOLEAN NOT NULL DEFAULT false;

