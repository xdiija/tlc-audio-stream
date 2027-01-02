-- CreateEnum
CREATE TYPE "TrackStatus" AS ENUM ('importing', 'ready', 'failed');

-- AlterTable
ALTER TABLE "Track" ADD COLUMN     "failureReason" VARCHAR,
ADD COLUMN     "pendingAudioKey" VARCHAR,
ADD COLUMN     "sourceVideoId" VARCHAR(11),
ADD COLUMN     "status" "TrackStatus" NOT NULL DEFAULT 'ready';

-- CreateIndex
CREATE INDEX "Track_userId_status_idx" ON "Track"("userId", "status");

-- CreateIndex
CREATE INDEX "Track_userId_sourceVideoId_idx" ON "Track"("userId", "sourceVideoId");
