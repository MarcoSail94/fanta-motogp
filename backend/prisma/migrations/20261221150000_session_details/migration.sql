-- Dettagli delle classifiche ufficiali (distacchi, velocità) e report di sessione (meteo, giro più veloce, record).
-- Lo storico si riempie con backend/scripts/backfillSessionDetails.ts.
-- AlterTable
ALTER TABLE "RaceResult" ADD COLUMN     "averageSpeed" DOUBLE PRECISION,
ADD COLUMN     "gapFirst" DOUBLE PRECISION,
ADD COLUMN     "lapsBehind" INTEGER,
ADD COLUMN     "topSpeed" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "SessionReport" (
    "id" TEXT NOT NULL,
    "raceId" TEXT NOT NULL,
    "category" "Category" NOT NULL,
    "session" "SessionType" NOT NULL,
    "track" TEXT,
    "weather" TEXT,
    "airTemp" INTEGER,
    "groundTemp" INTEGER,
    "humidity" INTEGER,
    "fastestLapRiderId" TEXT,
    "fastestLapTime" TEXT,
    "fastestLapNumber" INTEGER,
    "fastestLapSpeed" DOUBLE PRECISION,
    "fastestLapIsRecord" BOOLEAN NOT NULL DEFAULT false,
    "circuitRecordRider" TEXT,
    "circuitRecordTime" TEXT,
    "circuitRecordSpeed" DOUBLE PRECISION,
    "circuitRecordYear" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SessionReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SessionReport_raceId_category_session_key" ON "SessionReport"("raceId", "category", "session");

-- AddForeignKey
ALTER TABLE "SessionReport" ADD CONSTRAINT "SessionReport_raceId_fkey" FOREIGN KEY ("raceId") REFERENCES "Race"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionReport" ADD CONSTRAINT "SessionReport_fastestLapRiderId_fkey" FOREIGN KEY ("fastestLapRiderId") REFERENCES "Rider"("id") ON DELETE SET NULL ON UPDATE CASCADE;

