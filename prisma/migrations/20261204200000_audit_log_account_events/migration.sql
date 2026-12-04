-- Account-level events (sign-up, sign-in) happen outside any workspace,
-- so they are stored with workspaceId NULL. See docs/DATA-MODEL.md.

-- AlterTable
ALTER TABLE "audit_logs" ALTER COLUMN "workspaceId" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "audit_logs_actorId_createdAt_idx" ON "audit_logs"("actorId", "createdAt");

