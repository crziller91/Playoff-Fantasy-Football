-- Player sync fields for the daily Sleeper sync (issue #12)

-- Player.id was assigned by hand in the seed script. Give it a sequence so
-- synced players get new ids, starting after the highest existing id so
-- rows referenced by DraftPick / PlayerScore keep their ids.
CREATE SEQUENCE "Player_id_seq";
ALTER TABLE "Player" ALTER COLUMN "id" SET DEFAULT nextval('"Player_id_seq"');
ALTER SEQUENCE "Player_id_seq" OWNED BY "Player"."id";
SELECT setval('"Player_id_seq"', COALESCE((SELECT MAX("id") FROM "Player"), 0) + 1, false);

-- AlterTable
ALTER TABLE "Player" ADD COLUMN     "espnId" TEXT,
ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "injuryStatus" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN     "searchRank" INTEGER,
ADD COLUMN     "status" TEXT,
ADD COLUMN     "team" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Player_externalId_key" ON "Player"("externalId");

-- CreateIndex
CREATE INDEX "Player_isActive_position_idx" ON "Player"("isActive", "position");
