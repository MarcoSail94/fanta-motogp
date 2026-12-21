// backend/scripts/backfillSessionDetails.ts
// Recupera dalle classifiche ufficiali i dettagli che l'import salva solo da ora in poi:
// distacchi, giri di ritardo e velocità media (gara e Sprint), velocità massima e pole (qualifica),
// giro più veloce, meteo e record della pista (report di sessione). Non ricalcola i punteggi.
// Uso:
//   npx ts-node backend/scripts/backfillSessionDetails.ts [--season 2026] [--dry-run]
import axios from 'axios';
import { Category, Prisma, PrismaClient, SessionType } from '@prisma/client';
import { CATEGORY_MAPPING } from '../src/services/motogpApiService';
import { pickApiSession } from '../src/services/raceCancellationService';
import { pickQualifyingSessions } from '../src/services/qualifyingSessions';
import { buildSessionReport, DetailSession, resultDetails } from '../src/services/sessionDetails';

const prisma = new PrismaClient();
const API = 'https://api.pulselive.motogp.com/motogp';
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

const getJson = async (url: string, attempts = 3): Promise<any> => {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await axios.get(url, { timeout: 20000 });
      await delay(150);
      return response.data;
    } catch (error: any) {
      // Un 404 non si risolve riprovando
      if (attempt >= attempts || error?.response?.status === 404) throw error;
      await delay(1000 * attempt);
    }
  }
};

// Le gare importate con l'id dell'API dei risultati non esistono tra gli eventi del calendario
const resultsEventUuid = async (apiEventId: string) => {
  try {
    const event = await getJson(`${API}/v1/events/${apiEventId}`);
    return event?.['results-api-event-uuid'] ?? apiEventId;
  } catch (error: any) {
    if (error?.response?.status === 404) return apiEventId;
    throw error;
  }
};

const classification = async (sessionId: string) => {
  const data = await getJson(`${API}/v2/results/classifications?session=${sessionId}&test=false`);
  return { rows: (data?.classification ?? []) as any[], records: data?.records ?? [] };
};

interface RowUpdate {
  riderId: string;
  gapFirst: number | null;
  lapsBehind: number | null;
  averageSpeed: number | null;
  topSpeed: number | null;
}

// Un solo UPDATE per sessione: ogni giro fino al database remoto costa
const applyRowUpdates = async (raceId: string, session: SessionType, updates: RowUpdate[]) => {
  if (updates.length === 0) return 0;
  const values = Prisma.join(updates.map(update => Prisma.sql`(
    ${update.riderId}, ${update.gapFirst}::float8, ${update.lapsBehind}::int, ${update.averageSpeed}::float8, ${update.topSpeed}::float8
  )`));
  return prisma.$executeRaw`
    UPDATE "RaceResult" AS rr
    SET "gapFirst" = v.gap, "lapsBehind" = v.laps, "averageSpeed" = v.avg, "topSpeed" = v.top
    FROM (VALUES ${values}) AS v("riderId", gap, laps, avg, top)
    WHERE rr."raceId" = ${raceId} AND rr."session" = ${session}::"SessionType" AND rr."riderId" = v."riderId"`;
};

async function backfillSessionDetails() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const seasonIndex = args.indexOf('--season');
  const season = seasonIndex >= 0 ? Number(args[seasonIndex + 1]) : undefined;

  const riders = await prisma.rider.findMany({ where: { apiRiderId: { not: null } }, select: { id: true, apiRiderId: true } });
  const riderByApiId = new Map(riders.map(rider => [rider.apiRiderId!, rider.id]));

  const races = await prisma.race.findMany({
    where: { apiEventId: { not: null }, results: { some: {} }, ...(season ? { season } : {}) },
    orderBy: { gpDate: 'asc' },
    select: { id: true, name: true, season: true, apiEventId: true },
  });
  console.log(`${dryRun ? '[PROVA] ' : ''}${races.length} gare da completare.`);

  let rowsUpdated = 0;
  let reports = 0;
  for (const race of races) {
    try {
      const eventUuid = await resultsEventUuid(race.apiEventId!);
      const summary: string[] = [];

      for (const [categoryUuid, category] of Object.entries(CATEGORY_MAPPING) as Array<[string, Category]>) {
        const sessions: any[] = await getJson(`${API}/v1/results/sessions?eventUuid=${eventUuid}&categoryUuid=${categoryUuid}`);
        const ofType = (type: string) => sessions.filter(session => session.type === type);

        const targets: Array<{ type: SessionType; session: any }> = [];
        const raceSession = pickApiSession(ofType('RAC'));
        const sprintSession = pickApiSession(ofType('SPR'));
        if (raceSession?.status === 'FINISHED') targets.push({ type: SessionType.RACE, session: raceSession });
        if (sprintSession?.status === 'FINISHED') targets.push({ type: SessionType.SPRINT, session: sprintSession });

        for (const { type, session } of targets) {
          const { rows, records } = await classification(session.id);
          const updates = rows.flatMap(row => {
            const riderId = riderByApiId.get(row?.rider?.riders_api_uuid);
            return riderId ? [{ riderId, ...resultDetails(row, type as DetailSession) }] : [];
          });
          const report = buildSessionReport(session, records);
          if (!dryRun) {
            rowsUpdated += await applyRowUpdates(race.id, type, updates);
            await saveReport(race.id, category, type, report, riderByApiId);
          } else {
            rowsUpdated += updates.length;
          }
          reports++;
          summary.push(`${category} ${type === SessionType.RACE ? 'gara' : 'Sprint'}${report.fastestLapIsRecord ? ' (record)' : ''}`);
        }

        // Qualifica: velocità massima di Q2 e Q1, pole, condizioni e giro della pole da Q2
        const { q1, q2 } = pickQualifyingSessions<any>(sessions);
        if (q2?.status === 'FINISHED') {
          const q2Data = await classification(q2.id);
          const q1Rows = q1?.status === 'FINISHED' ? (await classification(q1.id)).rows : [];
          const seen = new Set<string>();
          const updates = [...q2Data.rows, ...q1Rows].flatMap(row => {
            const riderId = riderByApiId.get(row?.rider?.riders_api_uuid);
            if (!riderId || seen.has(riderId)) return [];
            seen.add(riderId);
            return [{ riderId, ...resultDetails(row, 'QUALIFYING') }];
          });
          const report = buildSessionReport(q2, q2Data.records);
          if (!dryRun) {
            rowsUpdated += await applyRowUpdates(race.id, SessionType.QUALIFYING, updates);
            await prisma.$executeRaw`
              UPDATE "RaceResult" SET "polePosition" = ("position" = 1)
              WHERE "raceId" = ${race.id} AND "session" = 'QUALIFYING' AND "category" = ${category}::"Category"`;
            await saveReport(race.id, category, SessionType.QUALIFYING, report, riderByApiId);
          } else {
            rowsUpdated += updates.length;
          }
          reports++;
          summary.push(`${category} qualifica`);
        }
      }

      console.log(`${race.season} ${race.name.trim()}: ${summary.length ? summary.join(', ') : 'nessuna sessione conclusa'}`);
    } catch (error: any) {
      console.error(`❌ ${race.name.trim()}: ${error.message}. Gara saltata, rilancia lo script per riprovare.`);
    }
  }

  console.log(`${dryRun ? '[PROVA] Da aggiornare' : 'Aggiornati'}: ${rowsUpdated} risultati e ${reports} report di sessione. Punteggi non ricalcolati.`);
}

async function saveReport(
  raceId: string,
  category: Category,
  session: SessionType,
  { fastestLapRiderApiId, ...report }: ReturnType<typeof buildSessionReport>,
  riderByApiId: Map<string, string>
) {
  const fastestLapRiderId = fastestLapRiderApiId ? riderByApiId.get(fastestLapRiderApiId) ?? null : null;
  const data = { ...report, fastestLapRiderId };
  await prisma.sessionReport.upsert({
    where: { raceId_category_session: { raceId, category, session } },
    update: data,
    create: { raceId, category, session, ...data },
  });
  if (session === SessionType.RACE || session === SessionType.SPRINT) {
    await prisma.$executeRaw`
      UPDATE "RaceResult" SET "fastestLap" = ("riderId" = ${fastestLapRiderId ?? ''})
      WHERE "raceId" = ${raceId} AND "session" = ${session}::"SessionType" AND "category" = ${category}::"Category"`;
  }
}

backfillSessionDetails()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
