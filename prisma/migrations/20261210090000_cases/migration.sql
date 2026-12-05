-- CreateEnum
CREATE TYPE "CaseEventType" AS ENUM ('CREATED', 'STATUS_CHANGED', 'PRIORITY_CHANGED', 'TYPE_CHANGED', 'QUEUE_CHANGED', 'ASSIGNED', 'TAG_ADDED', 'TAG_REMOVED', 'MESSAGES_ADDED');

-- AlterTable
ALTER TABLE "cases" ADD COLUMN     "assignedByRule" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "queues" ADD COLUMN     "autoAssign" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastAssignedUserId" UUID;

-- CreateTable
CREATE TABLE "case_events" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "actorId" UUID,
    "byRule" BOOLEAN NOT NULL DEFAULT false,
    "type" "CaseEventType" NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "case_events_workspaceId_caseId_createdAt_idx" ON "case_events"("workspaceId", "caseId", "createdAt");

-- AddForeignKey
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_workspaceId_caseId_fkey" FOREIGN KEY ("workspaceId", "caseId") REFERENCES "cases"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Like every table: RLS on, no policies (the Data API cannot reach it).
ALTER TABLE "case_events" ENABLE ROW LEVEL SECURITY;
