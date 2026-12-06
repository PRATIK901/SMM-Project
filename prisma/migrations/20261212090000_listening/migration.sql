-- Part 12: listening (topic builder fields, keyword themes, connected-profile
-- data, distribution type, Bluesky reposts, the COLLECT_LISTENING job).
-- includeTerms was never used: the builder has keywords + keywordMode instead.

-- CreateEnum
CREATE TYPE "ListeningKeywordMode" AS ENUM ('ANY', 'ALL');

-- AlterEnum
ALTER TYPE "JobType" ADD VALUE 'COLLECT_LISTENING';

-- AlterTable
ALTER TABLE "listening_messages" ADD COLUMN     "customerProfileId" UUID,
ADD COLUMN     "distributionType" TEXT,
ADD COLUMN     "isRepost" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "themes" ADD COLUMN     "keywords" TEXT[];

-- AlterTable
ALTER TABLE "topics" DROP COLUMN "includeTerms",
ADD COLUMN     "keywordMode" "ListeningKeywordMode" NOT NULL DEFAULT 'ANY',
ADD COLUMN     "lastCollectedAt" TIMESTAMPTZ(3),
ADD COLUMN     "networks" "ListeningNetwork"[];

-- CreateIndex
CREATE INDEX "listening_messages_workspaceId_customerProfileId_idx" ON "listening_messages"("workspaceId", "customerProfileId");

-- AddForeignKey
ALTER TABLE "listening_messages" ADD CONSTRAINT "listening_messages_workspaceId_customerProfileId_fkey" FOREIGN KEY ("workspaceId", "customerProfileId") REFERENCES "social_profiles"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

