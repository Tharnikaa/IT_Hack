-- CreateEnum
CREATE TYPE "SpamStatus" AS ENUM ('CLEAN', 'FLAGGED', 'QUARANTINED', 'CONFIRMED_SPAM');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'REPORTING_BLOCKED';

-- AlterTable
ALTER TABLE "issue_images" ADD COLUMN     "phash" CHAR(16);

-- AlterTable
ALTER TABLE "maintenance_issues" ADD COLUMN     "spam_reasons" JSONB,
ADD COLUMN     "spam_reviewed_at" TIMESTAMPTZ,
ADD COLUMN     "spam_reviewed_by" UUID,
ADD COLUMN     "spam_score" DECIMAL(4,3),
ADD COLUMN     "spam_status" "SpamStatus" NOT NULL DEFAULT 'CLEAN',
ADD COLUMN     "text_hash" CHAR(64);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "last_strike_at" TIMESTAMPTZ,
ADD COLUMN     "reporting_blocked_until" TIMESTAMPTZ,
ADD COLUMN     "spam_strikes" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "spam_tokens" (
    "token" VARCHAR(120) NOT NULL,
    "spam_df" INTEGER NOT NULL DEFAULT 0,
    "ham_df" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "spam_tokens_pkey" PRIMARY KEY ("token")
);

-- CreateIndex
CREATE INDEX "maintenance_issues_reported_by_created_at_idx" ON "maintenance_issues"("reported_by", "created_at");

-- CreateIndex
CREATE INDEX "maintenance_issues_reported_by_text_hash_created_at_idx" ON "maintenance_issues"("reported_by", "text_hash", "created_at");

-- CreateIndex
CREATE INDEX "maintenance_issues_spam_status_created_at_idx" ON "maintenance_issues"("spam_status", "created_at");
