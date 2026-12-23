-- AlterTable: stagione corrente della lega. Le leghe esistenti prendono la stagione più recente
-- in cui hanno punteggi, oppure il 2026 se non ne hanno.
ALTER TABLE "League" ADD COLUMN     "currentSeason" INTEGER;

UPDATE "League" AS l
SET "currentSeason" = COALESCE(
    (
        SELECT MAX(r."season")
        FROM "TeamScore" ts
        JOIN "Team" t ON t."id" = ts."teamId"
        JOIN "Race" r ON r."id" = ts."raceId"
        WHERE t."leagueId" = l."id"
    ),
    2026
);

ALTER TABLE "League" ALTER COLUMN "currentSeason" SET NOT NULL;

-- CreateTable
CREATE TABLE "LeagueSeasonArchive" (
    "id" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "archivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "racesScored" INTEGER NOT NULL,
    "standings" JSONB NOT NULL,
    "rosters" JSONB NOT NULL,
    "scoringRules" JSONB NOT NULL,
    "budget" INTEGER NOT NULL,

    CONSTRAINT "LeagueSeasonArchive_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LeagueSeasonArchive_leagueId_season_key" ON "LeagueSeasonArchive"("leagueId", "season");

-- AddForeignKey
ALTER TABLE "LeagueSeasonArchive" ADD CONSTRAINT "LeagueSeasonArchive_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "League"("id") ON DELETE CASCADE ON UPDATE CASCADE;
