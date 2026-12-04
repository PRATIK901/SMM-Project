-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Network" AS ENUM ('TWITTER', 'FACEBOOK', 'INSTAGRAM', 'LINKEDIN', 'YOUTUBE', 'PINTEREST', 'TIKTOK', 'GOOGLE_MY_BUSINESS', 'WHATSAPP', 'APPLE_APPSTORE', 'GOOGLE_PLAYSTORE', 'THREADS', 'BLUESKY');

-- CreateEnum
CREATE TYPE "ListeningNetwork" AS ENUM ('FACEBOOK', 'INSTAGRAM', 'LINKEDIN', 'YOUTUBE', 'TIKTOK', 'BLUESKY', 'TUMBLR', 'WWW');

-- CreateEnum
CREATE TYPE "PostType" AS ENUM ('TWEET', 'RETWEET', 'RETWEET_COMMENT', 'TWITTER_DIRECT_MESSAGE', 'TWITTER_FOLLOWER_ALERT', 'FACEBOOK_POST', 'FBCR_COMMENT', 'FACEBOOK_AD', 'FACEBOOK_AD_COMMENT', 'FACEBOOK_MESSENGER_PM', 'FACEBOOK_RATING', 'INSTAGRAM_MEDIA', 'INSTAGRAM_MEDIA_CAPTION_MENTION', 'INSTAGRAM_PHOTO_TAG', 'INSTAGRAM_DIRECT_MESSAGE', 'INSTAGRAM_STORY', 'INSTAGRAM_STORY_MENTION', 'INSTAGRAM_COMMENT_MENTION', 'INSTAGRAM_GRAPH_COMMENT', 'FB_INSTAGRAM_AD_POST', 'FB_INSTAGRAM_AD_COMMENT', 'TIKTOK_VIDEO', 'TIKTOK_VIDEO_COMMENT', 'TIKTOK_AD', 'TIKTOK_AD_COMMENT', 'TIKTOK_POST_MENTION', 'TIKTOK_COMMENT_MENTION', 'PINTEREST_PIN', 'PINTEREST_REPIN', 'APPLE_APPSTORE_REVIEW', 'APPLE_APPSTORE_REVIEW_REPLY', 'BLUESKY_POST', 'GOOGLE_MY_BUSINESS_REVIEW', 'GOOGLE_MY_BUSINESS_REVIEW_REPLY', 'GOOGLE_MY_BUSINESS_POST', 'GOOGLE_PLAYSTORE_REVIEW', 'GOOGLE_PLAYSTORE_REVIEW_REPLY', 'LINKEDIN_COMPANY_COMMENT', 'LINKEDIN_COMPANY_UPDATE', 'LINKEDIN_PERSONAL_POST', 'THREADS_POST', 'THREADS_REPLY', 'WHATSAPP_DIRECT_MESSAGE', 'YOUTUBE_VIDEO', 'YOUTUBE_COMMENT', 'YOUTUBE_POST');

-- CreateEnum
CREATE TYPE "ContentCategory" AS ENUM ('ALBUM', 'VIDEO', 'PHOTO', 'LINK', 'POLL', 'TEXT');

-- CreateEnum
CREATE TYPE "TagType" AS ENUM ('LABEL', 'CAMPAIGN');

-- CreateEnum
CREATE TYPE "MembershipRole" AS ENUM ('OWNER', 'ADMIN', 'MEMBER', 'VIEWER');

-- CreateEnum
CREATE TYPE "ConnectionStatus" AS ENUM ('CONNECTED', 'NEEDS_REAUTH', 'DISCONNECTED');

-- CreateEnum
CREATE TYPE "MediaType" AS ENUM ('PHOTO', 'VIDEO', 'DOCUMENT');

-- CreateEnum
CREATE TYPE "DeliveryType" AS ENUM ('SCHEDULED');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING', 'PUBLISHING', 'PUBLISHED', 'FAILED');

-- CreateEnum
CREATE TYPE "MessageActionType" AS ENUM ('REPLY', 'TAG', 'LIKE', 'COMPLETE');

-- CreateEnum
CREATE TYPE "CaseType" AS ENUM ('GENERAL', 'SUPPORT', 'LEAD', 'QUESTION', 'FEEDBACK');

-- CreateEnum
CREATE TYPE "CasePriority" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'UNDEFINED');

-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('OPEN', 'ON_HOLD', 'CLOSED');

-- CreateEnum
CREATE TYPE "CaseMessageDirection" AS ENUM ('RECEIVED', 'SENT');

-- CreateEnum
CREATE TYPE "Sentiment" AS ENUM ('POSITIVE', 'NEUTRAL', 'NEGATIVE', 'UNCLASSIFIED');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('INR', 'USD');

-- CreateEnum
CREATE TYPE "BillingInterval" AS ENUM ('MONTHLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('TRIALING', 'ACTIVE', 'PAST_DUE', 'CANCELED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "authUserId" UUID NOT NULL,
    "name" TEXT,
    "email" TEXT NOT NULL,
    "timezone" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plans" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "maxProfiles" INTEGER,
    "maxUsers" INTEGER,
    "maxScheduledPostsPerMonth" INTEGER,
    "maxTopics" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_prices" (
    "id" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "currency" "Currency" NOT NULL,
    "interval" "BillingInterval" NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plan_prices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspaces" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "planId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memberships" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "MembershipRole" NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "groups" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "teams" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "queues" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "queues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "queue_teams" (
    "workspaceId" UUID NOT NULL,
    "queueId" UUID NOT NULL,
    "teamId" UUID NOT NULL,

    CONSTRAINT "queue_teams_pkey" PRIMARY KEY ("queueId","teamId")
);

-- CreateTable
CREATE TABLE "tags" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "type" "TagType" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "anyGroup" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tag_groups" (
    "workspaceId" UUID NOT NULL,
    "tagId" UUID NOT NULL,
    "groupId" UUID NOT NULL,

    CONSTRAINT "tag_groups_pkey" PRIMARY KEY ("tagId","groupId")
);

-- CreateTable
CREATE TABLE "social_profiles" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "networkType" "Network" NOT NULL,
    "name" TEXT NOT NULL,
    "nativeName" TEXT,
    "nativeId" TEXT NOT NULL,
    "networkMetadataAddress" TEXT,
    "networkMetadataStoreCode" TEXT,
    "connectionStatus" "ConnectionStatus" NOT NULL DEFAULT 'CONNECTED',
    "providerKey" TEXT NOT NULL,
    "accessTokenEncrypted" TEXT,
    "refreshTokenEncrypted" TEXT,
    "tokenExpiresAt" TIMESTAMPTZ(3),
    "lastSyncedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "social_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social_profile_groups" (
    "workspaceId" UUID NOT NULL,
    "profileId" UUID NOT NULL,
    "groupId" UUID NOT NULL,

    CONSTRAINT "social_profile_groups_pkey" PRIMARY KEY ("profileId","groupId")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "storagePath" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "originalFilename" TEXT,
    "mediaType" "MediaType" NOT NULL,
    "expiresAt" TIMESTAMPTZ(3),
    "uploadedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publishing_posts" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "text" TEXT,
    "isDraft" BOOLEAN NOT NULL DEFAULT true,
    "createdById" UUID,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "publishing_posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publishing_post_profiles" (
    "workspaceId" UUID NOT NULL,
    "publishingPostId" UUID NOT NULL,
    "profileId" UUID NOT NULL,

    CONSTRAINT "publishing_post_profiles_pkey" PRIMARY KEY ("publishingPostId","profileId")
);

-- CreateTable
CREATE TABLE "publishing_post_media" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "publishingPostId" UUID NOT NULL,
    "mediaAssetId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "facebookUniversalVideoId" VARCHAR(255),
    "facebookCustomLabels" TEXT[],

    CONSTRAINT "publishing_post_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publishing_post_tags" (
    "workspaceId" UUID NOT NULL,
    "publishingPostId" UUID NOT NULL,
    "tagId" UUID NOT NULL,

    CONSTRAINT "publishing_post_tags_pkey" PRIMARY KEY ("publishingPostId","tagId")
);

-- CreateTable
CREATE TABLE "post_deliveries" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "publishingPostId" UUID NOT NULL,
    "profileId" UUID NOT NULL,
    "type" "DeliveryType" NOT NULL DEFAULT 'SCHEDULED',
    "deliveryStatus" "DeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "scheduledTime" TIMESTAMPTZ(3) NOT NULL,
    "publishedMessageId" UUID,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "post_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "profileId" UUID NOT NULL,
    "guid" TEXT NOT NULL,
    "network" "Network" NOT NULL,
    "postType" "PostType" NOT NULL,
    "postCategory" TEXT,
    "contentCategory" "ContentCategory",
    "text" TEXT,
    "title" TEXT,
    "permaLink" TEXT,
    "fromGuid" TEXT,
    "fromName" TEXT,
    "fromScreenName" TEXT,
    "fromProfilePicture" TEXT,
    "createdTime" TIMESTAMPTZ(3) NOT NULL,
    "languageCode" TEXT,
    "visualMedia" JSONB,
    "clickthroughLink" JSONB,
    "hashtags" TEXT[],
    "reviewRatings" JSONB,
    "isBoosted" BOOLEAN,
    "pinterestBoardName" TEXT,
    "facebookVideoTrackingInfo" JSONB,
    "parentMessageId" UUID,
    "publishingPostId" UUID,
    "sentById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_actions" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "type" "MessageActionType" NOT NULL,
    "actorId" UUID,
    "actionTime" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_tags" (
    "workspaceId" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "tagId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_tags_pkey" PRIMARY KEY ("messageId","tagId")
);

-- CreateTable
CREATE TABLE "cases" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "groupId" UUID,
    "type" "CaseType",
    "priority" "CasePriority" NOT NULL DEFAULT 'UNDEFINED',
    "status" "CaseStatus" NOT NULL DEFAULT 'OPEN',
    "queueId" UUID,
    "assignedById" UUID,
    "createdById" UUID,
    "createdTime" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedTime" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "latestActivityTime" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastClosedTime" TIMESTAMPTZ(3),

    CONSTRAINT "cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_assignees" (
    "workspaceId" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "userId" UUID NOT NULL,

    CONSTRAINT "case_assignees_pkey" PRIMARY KEY ("caseId","userId")
);

-- CreateTable
CREATE TABLE "case_messages" (
    "workspaceId" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "direction" "CaseMessageDirection" NOT NULL,
    "isAnchor" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "case_messages_pkey" PRIMARY KEY ("caseId","messageId")
);

-- CreateTable
CREATE TABLE "case_tags" (
    "workspaceId" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "tagId" UUID NOT NULL,
    "updatedById" UUID,
    "updatedTime" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "case_tags_pkey" PRIMARY KEY ("caseId","tagId")
);

-- CreateTable
CREATE TABLE "case_comments" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "authorId" UUID,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "case_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profile_metrics_daily" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "profileId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "metrics" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "profile_metrics_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "post_metrics_lifetime" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "metrics" JSONB NOT NULL,
    "capturedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_metrics_lifetime_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topics" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "topicType" TEXT NOT NULL,
    "description" TEXT,
    "keywords" TEXT[],
    "includeTerms" TEXT[],
    "excludeTerms" TEXT[],
    "availabilityTime" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "theme_groups" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "topicId" UUID NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "theme_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "themes" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "themeGroupId" UUID NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "themes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listening_messages" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "topicId" UUID NOT NULL,
    "guid" TEXT NOT NULL,
    "network" "ListeningNetwork" NOT NULL,
    "contentCategory" "ContentCategory",
    "createdTime" TIMESTAMPTZ(3) NOT NULL,
    "text" TEXT,
    "title" TEXT,
    "permaLink" TEXT,
    "profileGuid" TEXT,
    "fromGuid" TEXT,
    "fromName" TEXT,
    "fromScreenName" TEXT,
    "fromProfilePicture" TEXT,
    "fromProfileUrl" TEXT,
    "fromFollowersCount" INTEGER,
    "hashtags" TEXT[],
    "visualMedia" JSONB,
    "sentiment" "Sentiment",
    "sentimentRaw" DOUBLE PRECISION,
    "language" TEXT,
    "locationCity" TEXT,
    "locationProvince" TEXT,
    "locationCountry" TEXT,
    "sourceName" TEXT,
    "sourceUrl" TEXT,
    "parentMessageId" TEXT,
    "explicitLabel" BOOLEAN,
    "explicitProbability" DOUBLE PRECISION,
    "mentions" TEXT[],
    "emoticons" TEXT[],
    "keywords" TEXT[],
    "relatedWords" TEXT[],
    "engagements" INTEGER,
    "likes" INTEGER,
    "replies" INTEGER,
    "sharesCount" INTEGER,
    "quoteCount" INTEGER,
    "reshareCount" INTEGER,
    "repostCount" INTEGER,
    "impressions" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "listening_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listening_message_themes" (
    "workspaceId" UUID NOT NULL,
    "listeningMessageId" UUID NOT NULL,
    "themeId" UUID NOT NULL,

    CONSTRAINT "listening_message_themes_pkey" PRIMARY KEY ("listeningMessageId","themeId")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "status" "SubscriptionStatus" NOT NULL,
    "trialEndsAt" TIMESTAMPTZ(3),
    "currentPeriodEnd" TIMESTAMPTZ(3),
    "provider" TEXT,
    "providerCustomerId" TEXT,
    "providerSubscriptionId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_profiles" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "legalName" TEXT NOT NULL,
    "addressLine1" TEXT NOT NULL,
    "addressLine2" TEXT,
    "city" TEXT,
    "state" TEXT,
    "postalCode" TEXT,
    "country" TEXT NOT NULL,
    "taxId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "billing_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "actorId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_authUserId_key" ON "users"("authUserId");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "plans_code_key" ON "plans"("code");

-- CreateIndex
CREATE UNIQUE INDEX "plan_prices_planId_currency_interval_key" ON "plan_prices"("planId", "currency", "interval");

-- CreateIndex
CREATE UNIQUE INDEX "workspaces_slug_key" ON "workspaces"("slug");

-- CreateIndex
CREATE INDEX "workspaces_planId_idx" ON "workspaces"("planId");

-- CreateIndex
CREATE INDEX "memberships_userId_idx" ON "memberships"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_workspaceId_userId_key" ON "memberships"("workspaceId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "memberships_workspaceId_id_key" ON "memberships"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "groups_workspaceId_name_idx" ON "groups"("workspaceId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "groups_workspaceId_id_key" ON "groups"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "teams_workspaceId_id_key" ON "teams"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "queues_workspaceId_id_key" ON "queues"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "queue_teams_workspaceId_teamId_idx" ON "queue_teams"("workspaceId", "teamId");

-- CreateIndex
CREATE INDEX "tags_workspaceId_active_idx" ON "tags"("workspaceId", "active");

-- CreateIndex
CREATE UNIQUE INDEX "tags_workspaceId_id_key" ON "tags"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "tag_groups_workspaceId_groupId_idx" ON "tag_groups"("workspaceId", "groupId");

-- CreateIndex
CREATE INDEX "social_profiles_workspaceId_connectionStatus_idx" ON "social_profiles"("workspaceId", "connectionStatus");

-- CreateIndex
CREATE UNIQUE INDEX "social_profiles_workspaceId_id_key" ON "social_profiles"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "social_profiles_workspaceId_networkType_nativeId_key" ON "social_profiles"("workspaceId", "networkType", "nativeId");

-- CreateIndex
CREATE INDEX "social_profile_groups_workspaceId_groupId_idx" ON "social_profile_groups"("workspaceId", "groupId");

-- CreateIndex
CREATE INDEX "media_assets_workspaceId_createdAt_idx" ON "media_assets"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_workspaceId_id_key" ON "media_assets"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "publishing_posts_workspaceId_createdAt_idx" ON "publishing_posts"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "publishing_posts_workspaceId_groupId_idx" ON "publishing_posts"("workspaceId", "groupId");

-- CreateIndex
CREATE UNIQUE INDEX "publishing_posts_workspaceId_id_key" ON "publishing_posts"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "publishing_post_profiles_workspaceId_profileId_idx" ON "publishing_post_profiles"("workspaceId", "profileId");

-- CreateIndex
CREATE INDEX "publishing_post_media_workspaceId_mediaAssetId_idx" ON "publishing_post_media"("workspaceId", "mediaAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "publishing_post_media_publishingPostId_position_key" ON "publishing_post_media"("publishingPostId", "position");

-- CreateIndex
CREATE INDEX "publishing_post_tags_workspaceId_tagId_idx" ON "publishing_post_tags"("workspaceId", "tagId");

-- CreateIndex
CREATE INDEX "post_deliveries_workspaceId_scheduledTime_idx" ON "post_deliveries"("workspaceId", "scheduledTime");

-- CreateIndex
CREATE INDEX "post_deliveries_workspaceId_deliveryStatus_scheduledTime_idx" ON "post_deliveries"("workspaceId", "deliveryStatus", "scheduledTime");

-- CreateIndex
CREATE INDEX "post_deliveries_workspaceId_profileId_scheduledTime_idx" ON "post_deliveries"("workspaceId", "profileId", "scheduledTime");

-- CreateIndex
CREATE UNIQUE INDEX "post_deliveries_workspaceId_id_key" ON "post_deliveries"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "post_deliveries_publishingPostId_profileId_scheduledTime_key" ON "post_deliveries"("publishingPostId", "profileId", "scheduledTime");

-- CreateIndex
CREATE INDEX "messages_workspaceId_createdTime_idx" ON "messages"("workspaceId", "createdTime");

-- CreateIndex
CREATE INDEX "messages_workspaceId_profileId_createdTime_idx" ON "messages"("workspaceId", "profileId", "createdTime");

-- CreateIndex
CREATE INDEX "messages_workspaceId_postType_createdTime_idx" ON "messages"("workspaceId", "postType", "createdTime");

-- CreateIndex
CREATE INDEX "messages_workspaceId_languageCode_idx" ON "messages"("workspaceId", "languageCode");

-- CreateIndex
CREATE INDEX "messages_workspaceId_fromGuid_idx" ON "messages"("workspaceId", "fromGuid");

-- CreateIndex
CREATE INDEX "messages_workspaceId_parentMessageId_idx" ON "messages"("workspaceId", "parentMessageId");

-- CreateIndex
CREATE INDEX "messages_workspaceId_publishingPostId_idx" ON "messages"("workspaceId", "publishingPostId");

-- CreateIndex
CREATE UNIQUE INDEX "messages_workspaceId_id_key" ON "messages"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "messages_workspaceId_guid_key" ON "messages"("workspaceId", "guid");

-- CreateIndex
CREATE INDEX "message_actions_workspaceId_actionTime_idx" ON "message_actions"("workspaceId", "actionTime");

-- CreateIndex
CREATE INDEX "message_actions_messageId_type_actionTime_idx" ON "message_actions"("messageId", "type", "actionTime");

-- CreateIndex
CREATE INDEX "message_tags_workspaceId_tagId_idx" ON "message_tags"("workspaceId", "tagId");

-- CreateIndex
CREATE INDEX "cases_workspaceId_createdTime_idx" ON "cases"("workspaceId", "createdTime");

-- CreateIndex
CREATE INDEX "cases_workspaceId_updatedTime_idx" ON "cases"("workspaceId", "updatedTime");

-- CreateIndex
CREATE INDEX "cases_workspaceId_latestActivityTime_idx" ON "cases"("workspaceId", "latestActivityTime");

-- CreateIndex
CREATE INDEX "cases_workspaceId_status_idx" ON "cases"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "cases_workspaceId_priority_idx" ON "cases"("workspaceId", "priority");

-- CreateIndex
CREATE INDEX "cases_workspaceId_type_idx" ON "cases"("workspaceId", "type");

-- CreateIndex
CREATE INDEX "cases_workspaceId_queueId_idx" ON "cases"("workspaceId", "queueId");

-- CreateIndex
CREATE UNIQUE INDEX "cases_workspaceId_id_key" ON "cases"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "case_assignees_workspaceId_userId_idx" ON "case_assignees"("workspaceId", "userId");

-- CreateIndex
CREATE INDEX "case_messages_workspaceId_caseId_idx" ON "case_messages"("workspaceId", "caseId");

-- CreateIndex
CREATE UNIQUE INDEX "case_messages_workspaceId_messageId_key" ON "case_messages"("workspaceId", "messageId");

-- CreateIndex
CREATE INDEX "case_tags_workspaceId_tagId_idx" ON "case_tags"("workspaceId", "tagId");

-- CreateIndex
CREATE INDEX "case_comments_workspaceId_caseId_createdAt_idx" ON "case_comments"("workspaceId", "caseId", "createdAt");

-- CreateIndex
CREATE INDEX "profile_metrics_daily_workspaceId_date_idx" ON "profile_metrics_daily"("workspaceId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "profile_metrics_daily_profileId_date_key" ON "profile_metrics_daily"("profileId", "date");

-- CreateIndex
CREATE INDEX "post_metrics_lifetime_messageId_capturedAt_idx" ON "post_metrics_lifetime"("messageId", "capturedAt");

-- CreateIndex
CREATE INDEX "post_metrics_lifetime_workspaceId_capturedAt_idx" ON "post_metrics_lifetime"("workspaceId", "capturedAt");

-- CreateIndex
CREATE INDEX "topics_workspaceId_groupId_idx" ON "topics"("workspaceId", "groupId");

-- CreateIndex
CREATE UNIQUE INDEX "topics_workspaceId_id_key" ON "topics"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "theme_groups_workspaceId_topicId_idx" ON "theme_groups"("workspaceId", "topicId");

-- CreateIndex
CREATE UNIQUE INDEX "theme_groups_workspaceId_id_key" ON "theme_groups"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "themes_workspaceId_themeGroupId_idx" ON "themes"("workspaceId", "themeGroupId");

-- CreateIndex
CREATE UNIQUE INDEX "themes_workspaceId_id_key" ON "themes"("workspaceId", "id");

-- CreateIndex
CREATE INDEX "listening_messages_workspaceId_topicId_createdTime_idx" ON "listening_messages"("workspaceId", "topicId", "createdTime");

-- CreateIndex
CREATE INDEX "listening_messages_topicId_network_createdTime_idx" ON "listening_messages"("topicId", "network", "createdTime");

-- CreateIndex
CREATE INDEX "listening_messages_topicId_sentiment_createdTime_idx" ON "listening_messages"("topicId", "sentiment", "createdTime");

-- CreateIndex
CREATE UNIQUE INDEX "listening_messages_workspaceId_id_key" ON "listening_messages"("workspaceId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "listening_messages_topicId_guid_key" ON "listening_messages"("topicId", "guid");

-- CreateIndex
CREATE INDEX "listening_message_themes_workspaceId_themeId_idx" ON "listening_message_themes"("workspaceId", "themeId");

-- CreateIndex
CREATE UNIQUE INDEX "subscriptions_workspaceId_key" ON "subscriptions"("workspaceId");

-- CreateIndex
CREATE INDEX "subscriptions_status_idx" ON "subscriptions"("status");

-- CreateIndex
CREATE INDEX "subscriptions_planId_idx" ON "subscriptions"("planId");

-- CreateIndex
CREATE UNIQUE INDEX "billing_profiles_workspaceId_key" ON "billing_profiles"("workspaceId");

-- CreateIndex
CREATE INDEX "audit_logs_workspaceId_createdAt_idx" ON "audit_logs"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_workspaceId_entityType_entityId_idx" ON "audit_logs"("workspaceId", "entityType", "entityId");

-- AddForeignKey
ALTER TABLE "plan_prices" ADD CONSTRAINT "plan_prices_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memberships" ADD CONSTRAINT "memberships_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "groups" ADD CONSTRAINT "groups_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queues" ADD CONSTRAINT "queues_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_teams" ADD CONSTRAINT "queue_teams_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_teams" ADD CONSTRAINT "queue_teams_workspaceId_queueId_fkey" FOREIGN KEY ("workspaceId", "queueId") REFERENCES "queues"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queue_teams" ADD CONSTRAINT "queue_teams_workspaceId_teamId_fkey" FOREIGN KEY ("workspaceId", "teamId") REFERENCES "teams"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tags" ADD CONSTRAINT "tags_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tag_groups" ADD CONSTRAINT "tag_groups_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tag_groups" ADD CONSTRAINT "tag_groups_workspaceId_tagId_fkey" FOREIGN KEY ("workspaceId", "tagId") REFERENCES "tags"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tag_groups" ADD CONSTRAINT "tag_groups_workspaceId_groupId_fkey" FOREIGN KEY ("workspaceId", "groupId") REFERENCES "groups"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social_profiles" ADD CONSTRAINT "social_profiles_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social_profile_groups" ADD CONSTRAINT "social_profile_groups_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social_profile_groups" ADD CONSTRAINT "social_profile_groups_workspaceId_profileId_fkey" FOREIGN KEY ("workspaceId", "profileId") REFERENCES "social_profiles"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social_profile_groups" ADD CONSTRAINT "social_profile_groups_workspaceId_groupId_fkey" FOREIGN KEY ("workspaceId", "groupId") REFERENCES "groups"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_posts" ADD CONSTRAINT "publishing_posts_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_posts" ADD CONSTRAINT "publishing_posts_workspaceId_groupId_fkey" FOREIGN KEY ("workspaceId", "groupId") REFERENCES "groups"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_posts" ADD CONSTRAINT "publishing_posts_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_posts" ADD CONSTRAINT "publishing_posts_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_post_profiles" ADD CONSTRAINT "publishing_post_profiles_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_post_profiles" ADD CONSTRAINT "publishing_post_profiles_workspaceId_publishingPostId_fkey" FOREIGN KEY ("workspaceId", "publishingPostId") REFERENCES "publishing_posts"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_post_profiles" ADD CONSTRAINT "publishing_post_profiles_workspaceId_profileId_fkey" FOREIGN KEY ("workspaceId", "profileId") REFERENCES "social_profiles"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_post_media" ADD CONSTRAINT "publishing_post_media_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_post_media" ADD CONSTRAINT "publishing_post_media_workspaceId_publishingPostId_fkey" FOREIGN KEY ("workspaceId", "publishingPostId") REFERENCES "publishing_posts"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_post_media" ADD CONSTRAINT "publishing_post_media_workspaceId_mediaAssetId_fkey" FOREIGN KEY ("workspaceId", "mediaAssetId") REFERENCES "media_assets"("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_post_tags" ADD CONSTRAINT "publishing_post_tags_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_post_tags" ADD CONSTRAINT "publishing_post_tags_workspaceId_publishingPostId_fkey" FOREIGN KEY ("workspaceId", "publishingPostId") REFERENCES "publishing_posts"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publishing_post_tags" ADD CONSTRAINT "publishing_post_tags_workspaceId_tagId_fkey" FOREIGN KEY ("workspaceId", "tagId") REFERENCES "tags"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_deliveries" ADD CONSTRAINT "post_deliveries_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_deliveries" ADD CONSTRAINT "post_deliveries_workspaceId_publishingPostId_fkey" FOREIGN KEY ("workspaceId", "publishingPostId") REFERENCES "publishing_posts"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_deliveries" ADD CONSTRAINT "post_deliveries_workspaceId_profileId_fkey" FOREIGN KEY ("workspaceId", "profileId") REFERENCES "social_profiles"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_deliveries" ADD CONSTRAINT "post_deliveries_workspaceId_publishedMessageId_fkey" FOREIGN KEY ("workspaceId", "publishedMessageId") REFERENCES "messages"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_workspaceId_profileId_fkey" FOREIGN KEY ("workspaceId", "profileId") REFERENCES "social_profiles"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_workspaceId_parentMessageId_fkey" FOREIGN KEY ("workspaceId", "parentMessageId") REFERENCES "messages"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_workspaceId_publishingPostId_fkey" FOREIGN KEY ("workspaceId", "publishingPostId") REFERENCES "publishing_posts"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_actions" ADD CONSTRAINT "message_actions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_actions" ADD CONSTRAINT "message_actions_workspaceId_messageId_fkey" FOREIGN KEY ("workspaceId", "messageId") REFERENCES "messages"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_actions" ADD CONSTRAINT "message_actions_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_tags" ADD CONSTRAINT "message_tags_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_tags" ADD CONSTRAINT "message_tags_workspaceId_messageId_fkey" FOREIGN KEY ("workspaceId", "messageId") REFERENCES "messages"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_tags" ADD CONSTRAINT "message_tags_workspaceId_tagId_fkey" FOREIGN KEY ("workspaceId", "tagId") REFERENCES "tags"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_workspaceId_groupId_fkey" FOREIGN KEY ("workspaceId", "groupId") REFERENCES "groups"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_workspaceId_queueId_fkey" FOREIGN KEY ("workspaceId", "queueId") REFERENCES "queues"("workspaceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cases" ADD CONSTRAINT "cases_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_assignees" ADD CONSTRAINT "case_assignees_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_assignees" ADD CONSTRAINT "case_assignees_workspaceId_caseId_fkey" FOREIGN KEY ("workspaceId", "caseId") REFERENCES "cases"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_assignees" ADD CONSTRAINT "case_assignees_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_messages" ADD CONSTRAINT "case_messages_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_messages" ADD CONSTRAINT "case_messages_workspaceId_caseId_fkey" FOREIGN KEY ("workspaceId", "caseId") REFERENCES "cases"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_messages" ADD CONSTRAINT "case_messages_workspaceId_messageId_fkey" FOREIGN KEY ("workspaceId", "messageId") REFERENCES "messages"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_tags" ADD CONSTRAINT "case_tags_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_tags" ADD CONSTRAINT "case_tags_workspaceId_caseId_fkey" FOREIGN KEY ("workspaceId", "caseId") REFERENCES "cases"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_tags" ADD CONSTRAINT "case_tags_workspaceId_tagId_fkey" FOREIGN KEY ("workspaceId", "tagId") REFERENCES "tags"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_tags" ADD CONSTRAINT "case_tags_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_comments" ADD CONSTRAINT "case_comments_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_comments" ADD CONSTRAINT "case_comments_workspaceId_caseId_fkey" FOREIGN KEY ("workspaceId", "caseId") REFERENCES "cases"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "case_comments" ADD CONSTRAINT "case_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_metrics_daily" ADD CONSTRAINT "profile_metrics_daily_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_metrics_daily" ADD CONSTRAINT "profile_metrics_daily_workspaceId_profileId_fkey" FOREIGN KEY ("workspaceId", "profileId") REFERENCES "social_profiles"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_metrics_lifetime" ADD CONSTRAINT "post_metrics_lifetime_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_metrics_lifetime" ADD CONSTRAINT "post_metrics_lifetime_workspaceId_messageId_fkey" FOREIGN KEY ("workspaceId", "messageId") REFERENCES "messages"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topics" ADD CONSTRAINT "topics_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "topics" ADD CONSTRAINT "topics_workspaceId_groupId_fkey" FOREIGN KEY ("workspaceId", "groupId") REFERENCES "groups"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "theme_groups" ADD CONSTRAINT "theme_groups_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "theme_groups" ADD CONSTRAINT "theme_groups_workspaceId_topicId_fkey" FOREIGN KEY ("workspaceId", "topicId") REFERENCES "topics"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "themes" ADD CONSTRAINT "themes_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "themes" ADD CONSTRAINT "themes_workspaceId_themeGroupId_fkey" FOREIGN KEY ("workspaceId", "themeGroupId") REFERENCES "theme_groups"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listening_messages" ADD CONSTRAINT "listening_messages_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listening_messages" ADD CONSTRAINT "listening_messages_workspaceId_topicId_fkey" FOREIGN KEY ("workspaceId", "topicId") REFERENCES "topics"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listening_message_themes" ADD CONSTRAINT "listening_message_themes_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listening_message_themes" ADD CONSTRAINT "listening_message_themes_workspaceId_listeningMessageId_fkey" FOREIGN KEY ("workspaceId", "listeningMessageId") REFERENCES "listening_messages"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listening_message_themes" ADD CONSTRAINT "listening_message_themes_workspaceId_themeId_fkey" FOREIGN KEY ("workspaceId", "themeId") REFERENCES "themes"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_profiles" ADD CONSTRAINT "billing_profiles_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ============================================================================
-- Hand-written additions (not expressible in schema.prisma)
-- ============================================================================

-- Doc (Publishing Post, delivery.scheduled_times): "any seconds will be
-- rounded down to the nearest minute". The app rounds (src/lib/dates.ts);
-- the database refuses anything that is not on a whole minute.
ALTER TABLE "post_deliveries"
  ADD CONSTRAINT "post_deliveries_scheduledTime_whole_minute"
  CHECK (EXTRACT(SECOND FROM ("scheduledTime" AT TIME ZONE 'UTC')) = 0);

-- Doc (media.facebook.tracking.custom_labels): "Maximum 25 labels, each with
-- a maximum of 255 characters." (universal_video_id is VARCHAR(255).)
CREATE FUNCTION "public"."facebook_custom_labels_valid"(labels TEXT[])
  RETURNS BOOLEAN
  LANGUAGE sql
  IMMUTABLE
  SET search_path = ''
AS $$
  SELECT COALESCE(array_length(labels, 1), 0) <= 25
     AND NOT EXISTS (SELECT 1 FROM unnest(labels) AS l WHERE char_length(l) > 255)
$$;
-- Not callable through Supabase's Data API (RPC).
REVOKE EXECUTE ON FUNCTION "public"."facebook_custom_labels_valid"(TEXT[]) FROM PUBLIC, anon, authenticated;

ALTER TABLE "publishing_post_media"
  ADD CONSTRAINT "publishing_post_media_facebookCustomLabels_valid"
  CHECK ("public"."facebook_custom_labels_valid"("facebookCustomLabels"));

-- Media order on a post starts at 0.
ALTER TABLE "publishing_post_media"
  ADD CONSTRAINT "publishing_post_media_position_non_negative"
  CHECK ("position" >= 0);

-- Doc (Listening Message Fields, sentiment_raw): "A raw sentiment score
-- between 1 and -1."
ALTER TABLE "listening_messages"
  ADD CONSTRAINT "listening_messages_sentimentRaw_range"
  CHECK ("sentimentRaw" IS NULL OR "sentimentRaw" BETWEEN -1 AND 1);

-- Security: Supabase exposes the "public" schema through its Data API.
-- Enabling RLS with NO policies blocks every request made with the
-- publishable key. The app connects as "postgres" (BYPASSRLS) via Prisma,
-- so it is unaffected. Every new table in later migrations must do the same.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "plans" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "plan_prices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workspaces" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "teams" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "queues" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "queue_teams" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tag_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "social_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "social_profile_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "media_assets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "publishing_posts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "publishing_post_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "publishing_post_media" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "publishing_post_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "post_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "message_actions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "message_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "case_assignees" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "case_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "case_tags" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "case_comments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "profile_metrics_daily" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "post_metrics_lifetime" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "topics" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "theme_groups" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "themes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "listening_messages" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "listening_message_themes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "billing_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
