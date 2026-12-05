-- CreateTable
CREATE TABLE "publishing_post_network_texts" (
    "workspaceId" UUID NOT NULL,
    "publishingPostId" UUID NOT NULL,
    "network" "Network" NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "publishing_post_network_texts_pkey" PRIMARY KEY ("publishingPostId","network")
);

-- CreateIndex
CREATE INDEX "publishing_post_network_texts_workspaceId_idx" ON "publishing_post_network_texts"("workspaceId");

-- AddForeignKey
ALTER TABLE "publishing_post_network_texts" ADD CONSTRAINT "publishing_post_network_texts_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_post_network_texts" ADD CONSTRAINT "publishing_post_network_texts_workspaceId_publishingPostId_fkey" FOREIGN KEY ("workspaceId", "publishingPostId") REFERENCES "publishing_posts"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Every table has RLS on with no policies (the app uses Prisma; see the init migration).
ALTER TABLE "publishing_post_network_texts" ENABLE ROW LEVEL SECURITY;
