-- Playoff teams picked by an admin to filter draftable players (issue #18)

-- CreateTable
CREATE TABLE "PlayoffTeam" (
    "abbreviation" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlayoffTeam_pkey" PRIMARY KEY ("abbreviation")
);
