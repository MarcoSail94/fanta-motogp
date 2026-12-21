// backend/scripts/backfillResultSnapshots.ts
// Corregge categoria, team e numero salvati sui risultati con i dati delle classifiche ufficiali,
// così le gare passate mostrano il pilota come correva allora (es. Moreira in Moto2 nel 2026).
// Non ricalcola i punteggi. Uso:
//   npx ts-node backend/scripts/backfillResultSnapshots.ts [--season 2026] [--dry-run]
import axios from 'axios';
import { Category, PrismaClient } from '@prisma/client';
import { CATEGORY_MAPPING } from '../src/services/motogpApiService';

const prisma = new PrismaClient();
const API = 'https://api.pulselive.motogp.com/motogp';
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

interface AsRaced {
  category: Category;
  team: string | null;
  number: number | null;
}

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

// Pilota (UUID API) → come correva in questo evento, dalle classifiche di tutte le sessioni
const loadEventSnapshots = async (apiEventId: string) => {
  // Le gare importate con l'id dell'API dei risultati (es. quelle del 2025) non esistono
  // tra gli eventi del calendario: in quel caso l'id si usa così com'è, come fa l'app
  let resultsEventUuid = apiEventId;
  try {
    const event = await getJson(`${API}/v1/events/${apiEventId}`);
    resultsEventUuid = event?.['results-api-event-uuid'] ?? apiEventId;
  } catch (error: any) {
    if (error?.response?.status !== 404) throw error;
  }
  const snapshots = new Map<string, AsRaced>();

  for (const [categoryUuid, category] of Object.entries(CATEGORY_MAPPING)) {
    const sessions: any[] = await getJson(
      `${API}/v1/results/sessions?eventUuid=${resultsEventUuid}&categoryUuid=${categoryUuid}`
    );
    for (const session of sessions) {
      if (session.status !== 'FINISHED') continue;
      const data = await getJson(`${API}/v2/results/classifications?session=${session.id}&test=false`);
      for (const row of data?.classification ?? []) {
        const uuid = row.rider?.riders_api_uuid;
        if (!uuid) continue;
        const known = snapshots.get(uuid);
        snapshots.set(uuid, {
          category,
          team: row.team_name || known?.team || null,
          number: row.rider?.number ?? known?.number ?? null,
        });
      }
    }
  }
  return snapshots;
};

async function backfillResultSnapshots() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const seasonIndex = args.indexOf('--season');
  const season = seasonIndex >= 0 ? Number(args[seasonIndex + 1]) : undefined;

  const races = await prisma.race.findMany({
    where: { apiEventId: { not: null }, results: { some: {} }, ...(season ? { season } : {}) },
    orderBy: { gpDate: 'asc' },
    select: { id: true, name: true, season: true, apiEventId: true },
  });
  console.log(`${dryRun ? '[PROVA] ' : ''}${races.length} gare con risultati da controllare.`);

  let changedResults = 0;
  for (const race of races) {
    try {
      const snapshots = await loadEventSnapshots(race.apiEventId!);
      const results = await prisma.raceResult.findMany({
        where: { raceId: race.id },
        select: { id: true, category: true, team: true, number: true, rider: { select: { name: true, apiRiderId: true } } },
      });

      const changes = results.flatMap(result => {
        const asRaced = result.rider.apiRiderId ? snapshots.get(result.rider.apiRiderId) : undefined;
        if (!asRaced) return [];
        const differs = asRaced.category !== result.category
          || (asRaced.team ?? result.team) !== result.team
          || (asRaced.number ?? result.number) !== result.number;
        return differs ? [{ result, asRaced }] : [];
      });

      const moved = [...new Set(changes
        .filter(({ result, asRaced }) => result.category !== asRaced.category)
        .map(({ result, asRaced }) => `${result.rider.name} ${result.category}→${asRaced.category}`))];
      console.log(`${race.season} ${race.name}: ${changes.length} risultati da correggere${moved.length ? ` (categoria: ${moved.join(', ')})` : ''}`);

      if (!dryRun) {
        // Una scrittura per gruppo di valori uguali (in pratica una per pilota), non una per
        // risultato: ogni giro fino al database remoto costa, e una gara ha centinaia di risultati
        const groups = new Map<string, { data: AsRaced; ids: string[] }>();
        for (const { result, asRaced } of changes) {
          const data: AsRaced = {
            category: asRaced.category,
            team: asRaced.team ?? result.team,
            number: asRaced.number ?? result.number,
          };
          const key = JSON.stringify(data);
          const group = groups.get(key) ?? { data, ids: [] };
          group.ids.push(result.id);
          groups.set(key, group);
        }
        await prisma.$transaction(
          [...groups.values()].map(({ data, ids }) =>
            prisma.raceResult.updateMany({ where: { id: { in: ids } }, data })
          )
        );
      }
      changedResults += changes.length;
    } catch (error: any) {
      console.error(`❌ ${race.name}: ${error.message}. Gara saltata, rilancia lo script per riprovare.`);
    }
  }

  console.log(`${dryRun ? '[PROVA] Da correggere' : 'Corretti'}: ${changedResults} risultati. Punteggi non ricalcolati.`);
}

backfillResultSnapshots()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
