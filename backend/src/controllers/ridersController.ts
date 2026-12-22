// backend/src/controllers/ridersController.ts
import { Request, Response } from 'express';
import { Prisma, PrismaClient } from '@prisma/client';
import { validationResult } from 'express-validator';
import { getLineupDeadline } from '../services/raceWeekendWindow';
import { toPublicPosition } from '../services/resultPositions';
import {
  buildRounds,
  headToHead,
  mostFrequent,
  predictionStats,
  standingPosition,
  StatsResult,
  summarizeSeason,
} from '../services/riderStatsService';

const prisma = new PrismaClient();

// GET /api/riders/web - NUOVA FUNZIONE PER LA WEB APP
export const getRidersForWeb = async (req: Request, res: Response) => {
  try {
    const {
      category,
      search,
      sortBy = 'value',
      sortOrder = 'desc',
      page = 1,
      limit = 20
    } = req.query;

    const skip = (Number(page) - 1) * Number(limit);

    const whereClauses: Prisma.Sql[] = [Prisma.sql`"isActive" = true`];
    if (category) {
      whereClauses.push(Prisma.sql`"category" = ${category}`);
    }
    if (search) {
      const searchString = `%${String(search)}%`;
      whereClauses.push(Prisma.sql`("name" ILIKE ${searchString} OR "team" ILIKE ${searchString})`);
    }

    const where = Prisma.sql`WHERE ${Prisma.join(whereClauses, ' AND ')}`;

    const riderTypeOrder = Prisma.sql`
      CASE "riderType"
        WHEN 'OFFICIAL' THEN 1
        WHEN 'REPLACEMENT' THEN 2
        WHEN 'WILDCARD' THEN 3
        WHEN 'TEST_RIDER' THEN 4
        ELSE 5
      END
    `;

    const orderBy = Prisma.sql`ORDER BY ${riderTypeOrder} ASC, "value" DESC, "number" ASC`;

    const ridersRaw: any[] = await prisma.$queryRaw`
      SELECT * FROM "Rider"
      ${where}
      ${orderBy}
      LIMIT ${Number(limit)}
      OFFSET ${skip}
    `;
    
    const riders = ridersRaw.map(rider => ({
      ...rider,
      number: Number(rider.number),
      value: Number(rider.value),
    }));

    const total = await prisma.rider.count({
        where: {
            isActive: true,
            ...(category && { category: category as any }),
            ...(search && {
                OR: [
                    { name: { contains: String(search), mode: 'insensitive' } },
                    { team: { contains: String(search), mode: 'insensitive' } },
                ]
            })
        }
    });

    res.json({
      riders, // Invia i dati corretti per il web
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit))
      }
    });
  } catch (error) {
    console.error('Errore recupero piloti per web:', error);
    res.status(500).json({ error: 'Errore nel recupero dei piloti' });
  }
};

// GET /api/riders - Lista piloti con filtri e ordinamento personalizzato
export const getRiders = async (req: Request, res: Response) => {
  try {
    const {
      category,
      search,
      sortBy = 'value',
      sortOrder = 'desc',
      page = 1,
      limit = 20
    } = req.query;

    const skip = (Number(page) - 1) * Number(limit);

    // Costruisci filtri
    const whereClauses: Prisma.Sql[] = [Prisma.sql`"isActive" = true`];
    if (category) {
      whereClauses.push(Prisma.sql`"category" = ${category}`);
    }
    if (search) {
      const searchString = `%${String(search)}%`;
      whereClauses.push(Prisma.sql`("name" ILIKE ${searchString} OR "team" ILIKE ${searchString})`);
    }

    const where = Prisma.sql`WHERE ${Prisma.join(whereClauses, ' AND ')}`;

    // Ordinamento personalizzato per riderType
    const riderTypeOrder = Prisma.sql`
      CASE "riderType"
        WHEN 'OFFICIAL' THEN 1
        WHEN 'REPLACEMENT' THEN 2
        WHEN 'WILDCARD' THEN 3
        WHEN 'TEST_RIDER' THEN 4
        ELSE 5
      END
    `;

    const orderBy = Prisma.sql`ORDER BY ${riderTypeOrder} ASC, "value" DESC, "number" ASC`;

    // Query piloti con ordinamento personalizzato
    const riders = await prisma.$queryRaw`
      SELECT * FROM "Rider"
      ${where}
      ${orderBy}
      LIMIT ${Number(limit)}
      OFFSET ${skip}
    `;

    const total = await prisma.rider.count({
        where: {
            isActive: true,
            ...(category && { category: category as any }),
            ...(search && {
                OR: [
                    { name: { contains: String(search), mode: 'insensitive' } },
                    { team: { contains: String(search), mode: 'insensitive' } },
                ]
            })
        }
    });

    res.json({
      riders,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit))
      }
    });
  } catch (error) {
    console.error('Errore recupero piloti:', error);
    res.status(500).json({ error: 'Errore nel recupero dei piloti' });
  }
};

// GET /api/riders/values - Valori di mercato
export const getRiderValues = async (req: Request, res: Response) => {
  try {
    const values = await prisma.rider.groupBy({
      by: ['category'],
      where: { isActive: true },
      _avg: { value: true },
      _min: { value: true },
      _max: { value: true },
      _count: true
    });

    res.json({ values });
  } catch (error) {
    console.error('Errore recupero valori:', error);
    res.status(500).json({ error: 'Errore nel recupero dei valori' });
  }
};

// PUT /api/riders/:id/value - Aggiorna valore pilota (ADMIN)
export const updateRiderValue = async (req: Request, res: Response) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { id } = req.params;
    const { value } = req.body;

    const updatedRider = await prisma.rider.update({
      where: { id },
      data: { value: Number(value) }
    });

    res.json({
      success: true,
      rider: updatedRider
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return res.status(404).json({ error: 'Pilota non trovato' });
    }

    console.error('Errore aggiornamento valore:', error);
    res.status(500).json({ error: 'Errore nell\'aggiornamento del valore' });
  }
};

// GET /api/riders/:id - Ottieni dettagli di un pilota
export const getRiderById = async (req: Request, res: Response) => {
  const { id } = req.params; // Corretto: usa 'id'

  try {
    const rider = await prisma.rider.findUnique({
      where: { id }, // Corretto: usa 'id'
      include: {
        statistics: {
          where: {
            season: new Date().getFullYear(),
          },
        },
        raceResults: {
          take: 10,
          orderBy: {
            race: {
              gpDate: 'desc',
            },
          },
          include: {
            race: {
              select: {
                id: true,
                name: true,
                circuit: true,
                gpDate: true,
              },
            },
          },
        },
      },
    });

    if (!rider) {
      return res.status(404).json({ error: 'Pilota non trovato' });
    }

    res.json({ rider });
  } catch (error) {
    console.error('Errore recupero dettagli pilota:', error);
    res.status(500).json({ error: 'Errore nel recupero dei dettagli del pilota' });
  }
};

// GET /api/riders/:id/stats?season=2026 - Statistiche del pilota calcolate dai risultati salvati
export const getRiderStats = async (req: Request, res: Response) => {
  const { id: riderId } = req.params;
  const requestedSeason = req.query.season ? parseInt(String(req.query.season), 10) : null;

  try {
    const rider = await prisma.rider.findUnique({ where: { id: riderId }, select: { id: true, name: true } });
    if (!rider) {
      return res.status(404).json({ error: 'Pilota non trovato' });
    }

    // Gara, Sprint e qualifica di tutte le stagioni: categoria e team sono quelli di ogni gara
    const allResults = (await prisma.raceResult.findMany({
      where: { riderId, session: { in: ['RACE', 'SPRINT', 'QUALIFYING'] } },
      select: {
        session: true, position: true, status: true, points: true, category: true, team: true, fastestLap: true,
        race: { select: { id: true, name: true, round: true, season: true, gpDate: true } },
      },
      orderBy: { race: { gpDate: 'asc' } },
    })).map(result => ({ ...result, position: toPublicPosition(result.position) })) as StatsResult[];

    const seasons = [...new Set(allResults.map(result => result.race.season))].sort((a, b) => b - a);
    if (seasons.length === 0) {
      return res.json({ rider, seasons: [], season: null, stats: null, rounds: [], standing: null, teammate: null, fanta: null, history: [] });
    }
    const season = requestedSeason && seasons.includes(requestedSeason) ? requestedSeason : seasons[0];

    // Classifica mondiale per stagione e categoria: punti di gare e Sprint, a parità le vittorie
    const standingRows = await prisma.$queryRaw<Array<{ season: number; category: string; riderId: string; points: number; wins: number }>>`
      SELECT ra."season" AS season, rr."category"::text AS category, rr."riderId" AS "riderId",
             COALESCE(SUM(rr."points"), 0)::int AS points,
             COUNT(*) FILTER (WHERE rr."session" = 'RACE' AND rr."position" = 1)::int AS wins
      FROM "RaceResult" rr JOIN "Race" ra ON ra."id" = rr."raceId"
      WHERE rr."session" IN ('RACE', 'SPRINT') AND ra."season" IN (${Prisma.join(seasons)})
      GROUP BY ra."season", rr."category", rr."riderId"`;

    const history = seasons.map(year => {
      const seasonResults = allResults.filter(result => result.race.season === year);
      const races = seasonResults.filter(result => result.session === 'RACE');
      const category = mostFrequent(races.map(result => result.category)) ?? seasonResults[0].category;
      const team = mostFrequent(races.map(result => result.team).filter((t): t is string => !!t));
      const summary = summarizeSeason(seasonResults.filter(result => result.category === category));
      return {
        season: year,
        category,
        team,
        points: summary.points,
        wins: summary.wins,
        podiums: summary.podiums,
        races: summary.races,
        standing: standingPosition(
          standingRows.filter(row => row.season === year && row.category === category),
          riderId
        ),
      };
    });

    const current = history.find(entry => entry.season === season)!;
    const seasonResults = allResults.filter(result => result.race.season === season && result.category === current.category);
    const rounds = buildRounds(seasonResults);

    // Compagno di squadra: chi ha corso più GP con lo stesso team e categoria in questa stagione
    let teammate = null;
    if (current.team) {
      const mateResults = await prisma.raceResult.findMany({
        where: {
          race: { season },
          category: current.category as any,
          team: current.team,
          riderId: { not: riderId },
          session: { in: ['RACE', 'SPRINT', 'QUALIFYING'] },
        },
        select: {
          riderId: true, session: true, position: true, status: true, points: true, category: true, team: true,
          rider: { select: { name: true } },
          race: { select: { id: true, name: true, round: true, season: true, gpDate: true } },
        },
      });
      const mateId = mostFrequent(mateResults.filter(result => result.session === 'RACE').map(result => result.riderId));
      if (mateId) {
        const mateSeason = mateResults
          .filter(result => result.riderId === mateId)
          .map(result => ({ ...result, position: toPublicPosition(result.position) })) as StatsResult[];
        teammate = {
          riderId: mateId,
          name: mateResults.find(result => result.riderId === mateId)!.rider.name,
          points: summarizeSeason(mateSeason).points,
          ...headToHead(rounds, buildRounds(mateSeason)),
        };
      }
    }

    // Fanta: formazioni scelte (non quelle di riserva) in cui era schierato, in tutte le leghe.
    // Solo delle gare con la scadenza passata: prima, il numero direbbe agli avversari chi è in formazione
    const now = new Date();
    const seasonRaces = await prisma.race.findMany({
      where: { season },
      select: { id: true, startDate: true, sprintDate: true },
    });
    const closedLineups = {
      isFallback: false,
      raceId: { in: seasonRaces.filter(race => getLineupDeadline(race) < now).map(race => race.id) },
    };
    const [picks, totalLineups] = await Promise.all([
      prisma.lineupRider.findMany({
        where: { riderId, lineup: closedLineups },
        select: { predictedPosition: true, lineup: { select: { raceId: true } } },
      }),
      prisma.raceLineup.count({ where: closedLineups }),
    ]);
    const finishByRace = new Map(rounds.map(row => [row.raceId, row.race]));
    const prediction = predictionStats(picks.map(pick => ({
      predicted: pick.predictedPosition,
      actual: finishByRace.get(pick.lineup.raceId) ?? null,
    })));

    res.json({
      rider,
      seasons,
      season,
      category: current.category,
      team: current.team,
      stats: summarizeSeason(seasonResults),
      standing: current.standing,
      rounds,
      teammate,
      fanta: { ...prediction, totalLineups },
      history,
    });
  } catch (error) {
    console.error('Errore recupero statistiche pilota:', error);
    res.status(500).json({ error: 'Errore nel recupero delle statistiche' });
  }
};

// GET /api/riders/by-category/:category - Ottieni piloti per categoria
export const getRidersByCategory = async (req: Request, res: Response) => {
  const { category } = req.params;

  if (!['MOTOGP', 'MOTO2', 'MOTO3'].includes(category)) {
    return res.status(400).json({ error: 'Categoria non valida' });
  }

  try {
    const riders = await prisma.rider.findMany({
      where: {
        category: category as any,
        isActive: true,
      },
      orderBy: [
        { value: 'desc' },
        { number: 'asc' },
      ],
    });

    res.json({
      category,
      riders,
      total: riders.length,
    });
  } catch (error) {
    console.error('Errore recupero piloti per categoria:', error);
    res.status(500).json({ error: 'Errore nel recupero dei piloti' });
  }
};
