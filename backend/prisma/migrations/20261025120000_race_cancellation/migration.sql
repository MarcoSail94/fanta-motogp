-- CreateTable
CREATE TABLE "RaceCancellation" (
    "id" TEXT NOT NULL,
    "raceId" TEXT NOT NULL,
    "category" "Category" NOT NULL,
    "session" "SessionType" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RaceCancellation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RaceCancellation_raceId_category_session_key" ON "RaceCancellation"("raceId", "category", "session");

-- AddForeignKey
ALTER TABLE "RaceCancellation" ADD CONSTRAINT "RaceCancellation_raceId_fkey" FOREIGN KEY ("raceId") REFERENCES "Race"("id") ON DELETE CASCADE ON UPDATE CASCADE;

