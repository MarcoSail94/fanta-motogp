-- AlterTable: categoria, team e numero del pilota al momento della gara.
-- I risultati esistenti partono dai valori attuali del pilota; lo script
-- backend/scripts/backfillResultSnapshots.ts li corregge con i dati dell'API.
ALTER TABLE "RaceResult" ADD COLUMN "category" "Category";
ALTER TABLE "RaceResult" ADD COLUMN "team" TEXT;
ALTER TABLE "RaceResult" ADD COLUMN "number" INTEGER;

UPDATE "RaceResult" AS rr
SET "category" = r."category", "team" = r."team", "number" = r."number"
FROM "Rider" AS r
WHERE r."id" = rr."riderId";

ALTER TABLE "RaceResult" ALTER COLUMN "category" SET NOT NULL;
