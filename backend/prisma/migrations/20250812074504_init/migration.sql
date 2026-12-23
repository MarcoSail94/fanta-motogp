-- CreateEnum
CREATE TYPE "public"."SessionType" AS ENUM ('SPRINT', 'RACE', 'QUALIFYING', 'FP1', 'FP2');

-- CreateEnum
CREATE TYPE "public"."RiderType" AS ENUM ('OFFICIAL', 'REPLACEMENT', 'WILDCARD', 'TEST_RIDER');

-- CreateEnum
CREATE TYPE "public"."Category" AS ENUM ('MOTOGP', 'MOTO2', 'MOTO3');

-- CreateEnum
CREATE TYPE "public"."LeagueRole" AS ENUM ('ADMIN', 'MEMBER');

-- CreateEnum
CREATE TYPE "public"."RaceStatus" AS ENUM ('FINISHED', 'DNF', 'DNS', 'DSQ');

-- CreateEnum
CREATE TYPE "public"."SyncType" AS ENUM ('RIDERS', 'CALENDAR', 'RACE_RESULTS');

-- CreateEnum
CREATE TYPE "public"."SyncStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "public"."NotificationType" AS ENUM ('RACE_REMINDER', 'LEAGUE_INVITE', 'TRADE_OFFER', 'RACE_RESULTS', 'SYSTEM');

-- CreateEnum
CREATE TYPE "public"."LineupVisibility" AS ENUM ('ALWAYS_VISIBLE', 'AFTER_DEADLINE');

-- CreateTable
CREATE TABLE "public"."User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "credits" INTEGER NOT NULL DEFAULT 1000,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Rider" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "team" TEXT NOT NULL,
    "category" "public"."Category" NOT NULL,
    "nationality" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "photoUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "riderType" "public"."RiderType" NOT NULL DEFAULT 'OFFICIAL',
    "apiRiderId" TEXT,

    CONSTRAINT "Rider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Team" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TeamRider" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "purchasePrice" INTEGER NOT NULL,
    "purchaseDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamRider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."LeagueRider" (
    "leagueId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,

    CONSTRAINT "LeagueRider_pkey" PRIMARY KEY ("leagueId","riderId")
);

-- CreateTable
CREATE TABLE "public"."League" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "isPrivate" BOOLEAN NOT NULL DEFAULT true,
    "maxTeams" INTEGER NOT NULL DEFAULT 10,
    "budget" INTEGER NOT NULL DEFAULT 1000,
    "teamsLocked" BOOLEAN NOT NULL DEFAULT true,
    "scoringRules" JSONB NOT NULL,
    "lineupVisibility" "public"."LineupVisibility" NOT NULL DEFAULT 'AFTER_DEADLINE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),

    CONSTRAINT "League_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."LeagueMember" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "leagueId" TEXT NOT NULL,
    "role" "public"."LeagueRole" NOT NULL DEFAULT 'MEMBER',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeagueMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Race" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "circuit" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "sprintDate" TIMESTAMP(3),
    "gpDate" TIMESTAMP(3) NOT NULL,
    "round" INTEGER NOT NULL,
    "season" INTEGER NOT NULL,
    "trackLayoutUrl" TEXT,
    "apiEventId" TEXT,
    "apiBroadcastId" TEXT,
    "apiSessionIds" JSONB,

    CONSTRAINT "Race_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."RaceLineup" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "raceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RaceLineup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."LineupRider" (
    "id" TEXT NOT NULL,
    "lineupId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "predictedPosition" INTEGER NOT NULL,

    CONSTRAINT "LineupRider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."RaceResult" (
    "id" TEXT NOT NULL,
    "raceId" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "session" "public"."SessionType" NOT NULL,
    "position" INTEGER,
    "points" INTEGER NOT NULL DEFAULT 0,
    "fastestLap" BOOLEAN NOT NULL DEFAULT false,
    "polePosition" BOOLEAN NOT NULL DEFAULT false,
    "dnf" BOOLEAN NOT NULL DEFAULT false,
    "time" TEXT,
    "totalLaps" INTEGER,
    "bestLap" JSONB,
    "fantasyPoints" INTEGER NOT NULL DEFAULT 0,
    "status" "public"."RaceStatus" NOT NULL DEFAULT 'FINISHED',

    CONSTRAINT "RaceResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."TeamScore" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "raceId" TEXT NOT NULL,
    "session" "public"."SessionType" NOT NULL,
    "totalPoints" INTEGER NOT NULL,
    "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "riderScores" JSONB,
    "lineupRiderId" TEXT,

    CONSTRAINT "TeamScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."RiderStats" (
    "id" TEXT NOT NULL,
    "riderId" TEXT NOT NULL,
    "season" INTEGER NOT NULL,
    "races" INTEGER NOT NULL DEFAULT 0,
    "wins" INTEGER NOT NULL DEFAULT 0,
    "podiums" INTEGER NOT NULL DEFAULT 0,
    "poles" INTEGER NOT NULL DEFAULT 0,
    "fastestLaps" INTEGER NOT NULL DEFAULT 0,
    "points" INTEGER NOT NULL DEFAULT 0,
    "avgPosition" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "RiderStats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" "public"."NotificationType" NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."SyncLog" (
    "id" TEXT NOT NULL,
    "type" "public"."SyncType" NOT NULL,
    "status" "public"."SyncStatus" NOT NULL,
    "message" TEXT,
    "details" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."_LeagueToRace" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_LeagueToRace_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "public"."User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "public"."User"("username");

-- CreateIndex
CREATE UNIQUE INDEX "Rider_apiRiderId_key" ON "public"."Rider"("apiRiderId");

-- CreateIndex
CREATE UNIQUE INDEX "Team_userId_leagueId_key" ON "public"."Team"("userId", "leagueId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamRider_teamId_riderId_key" ON "public"."TeamRider"("teamId", "riderId");

-- CreateIndex
CREATE UNIQUE INDEX "League_code_key" ON "public"."League"("code");

-- CreateIndex
CREATE UNIQUE INDEX "LeagueMember_userId_leagueId_key" ON "public"."LeagueMember"("userId", "leagueId");

-- CreateIndex
CREATE UNIQUE INDEX "Race_apiEventId_key" ON "public"."Race"("apiEventId");

-- CreateIndex
CREATE UNIQUE INDEX "Race_apiBroadcastId_key" ON "public"."Race"("apiBroadcastId");

-- CreateIndex
CREATE UNIQUE INDEX "RaceLineup_teamId_raceId_key" ON "public"."RaceLineup"("teamId", "raceId");

-- CreateIndex
CREATE UNIQUE INDEX "LineupRider_lineupId_riderId_key" ON "public"."LineupRider"("lineupId", "riderId");

-- CreateIndex
CREATE UNIQUE INDEX "RaceResult_raceId_riderId_session_key" ON "public"."RaceResult"("raceId", "riderId", "session");

-- CreateIndex
CREATE UNIQUE INDEX "TeamScore_teamId_raceId_session_key" ON "public"."TeamScore"("teamId", "raceId", "session");

-- CreateIndex
CREATE UNIQUE INDEX "RiderStats_riderId_season_key" ON "public"."RiderStats"("riderId", "season");

-- CreateIndex
CREATE INDEX "_LeagueToRace_B_index" ON "public"."_LeagueToRace"("B");

-- AddForeignKey
ALTER TABLE "public"."Team" ADD CONSTRAINT "Team_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Team" ADD CONSTRAINT "Team_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "public"."League"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TeamRider" ADD CONSTRAINT "TeamRider_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "public"."Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TeamRider" ADD CONSTRAINT "TeamRider_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "public"."Rider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LeagueRider" ADD CONSTRAINT "LeagueRider_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "public"."League"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LeagueRider" ADD CONSTRAINT "LeagueRider_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "public"."Rider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LeagueMember" ADD CONSTRAINT "LeagueMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LeagueMember" ADD CONSTRAINT "LeagueMember_leagueId_fkey" FOREIGN KEY ("leagueId") REFERENCES "public"."League"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RaceLineup" ADD CONSTRAINT "RaceLineup_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "public"."Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RaceLineup" ADD CONSTRAINT "RaceLineup_raceId_fkey" FOREIGN KEY ("raceId") REFERENCES "public"."Race"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LineupRider" ADD CONSTRAINT "LineupRider_lineupId_fkey" FOREIGN KEY ("lineupId") REFERENCES "public"."RaceLineup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."LineupRider" ADD CONSTRAINT "LineupRider_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "public"."Rider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RaceResult" ADD CONSTRAINT "RaceResult_raceId_fkey" FOREIGN KEY ("raceId") REFERENCES "public"."Race"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RaceResult" ADD CONSTRAINT "RaceResult_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "public"."Rider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TeamScore" ADD CONSTRAINT "TeamScore_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "public"."Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TeamScore" ADD CONSTRAINT "TeamScore_raceId_fkey" FOREIGN KEY ("raceId") REFERENCES "public"."Race"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."TeamScore" ADD CONSTRAINT "TeamScore_lineupRiderId_fkey" FOREIGN KEY ("lineupRiderId") REFERENCES "public"."LineupRider"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."RiderStats" ADD CONSTRAINT "RiderStats_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "public"."Rider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."_LeagueToRace" ADD CONSTRAINT "_LeagueToRace_A_fkey" FOREIGN KEY ("A") REFERENCES "public"."League"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."_LeagueToRace" ADD CONSTRAINT "_LeagueToRace_B_fkey" FOREIGN KEY ("B") REFERENCES "public"."Race"("id") ON DELETE CASCADE ON UPDATE CASCADE;
