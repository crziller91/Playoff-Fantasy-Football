-- Automatic live score updates (issue #13)

-- AlterTable
ALTER TABLE "PlayerScore" ADD COLUMN "manualOverride" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PlayerScore" ADD COLUMN "autoUpdatedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "LiveScoreSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "lastUpdateAt" TIMESTAMP(3),
    "lastError" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LiveScoreSettings_pkey" PRIMARY KEY ("id")
);
