// backend/src/controllers/racesController.ts
import { Request, Response } from 'express';
import { raceWeekendDetector } from '../services/raceWeekendDetector';
import { PrismaClient } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';
import { RaceCancellationInput, summarizeRaceCancellations } from '../services/raceCancellationService';
import { withPublicPosition, withRiderAsRaced } from '../services/resultPositions';
import { loadLeagueStandings } from '../services/standingsService';
import { pickBestAndWorst } from '../services/roundRecapService';
import {
  buildCategoryRaceStats,
  fantaRoundSummary,
  RaceStatsResult,
  standingsAfterRace,
} from '../services/raceStatsService';

const prisma = new PrismaClient();

const cancellationsSelect = { select: { category: true, session: true } } as const;

// Sostituisce le righe RaceCancellation con un riepilogo pronto per il frontend
const withCancellationInfo = <T extends { cancellations: RaceCancellationInput[] }>({ cancellations, ...race }: T) => ({
  ...race,
  ...summarizeRaceCancellations(cancellations),
});

// GET /api/races/upcoming
export const getUpcomingRaces = async (req: Request, res: Response) => {
  try {
    const races = await prisma.race.findMany({
      where: {
        // Usa endDate per mantenere la gara "futura" per tutto il weekend
        endDate: {
          gte: new Date(),
        },
      },
      orderBy: {
        gpDate: 'asc',
      },
      take: 10,
      include: { cancellations: cancellationsSelect },
    });
    res.json({ races: races.map(withCancellationInfo) });
  } catch (error) {
    console.error('Errore recupero gare future:', error);
    res.status(500).json({ error: 'Errore nel recupero delle gare' });
  }
};

// GET /api/races/past
export const getPastRaces = async (req: Request, res: Response) => {
  try {
    const races = await prisma.race.findMany({
      where: {
        // Considera la gara "passata" solo dopo la fine effettiva del weekend
        endDate: {
          lt: new Date(),
        },
      },
      orderBy: {
        gpDate: 'desc',
      },
      take: 20,
      include: {
        results: {
          select: {
            id: true,
            riderId: true,
          },
        },
        cancellations: cancellationsSelect,
      },
    });

    const racesWithStatus = races.map(race => ({
      ...withCancellationInfo(race),
      hasResults: race.results.length > 0,
      results: undefined,
    }));

    res.json({ races: racesWithStatus });
  } catch (error) {
    console.error('Errore recupero gare passate:', error);
    res.status(500).json({ error: 'Errore nel recupero delle gare passate' });
  }
};

// GET /api/races/:raceId
export const getRaceById = async (req: Request, res: Response) => {
  const { raceId } = req.params;

  try {
    const race = await prisma.race.findUnique({
      where: { id: raceId },
      include: {
        results: {
          include: {
            rider: true,
          },
          orderBy: {
            position: 'asc',
          },
        },
        cancellations: cancellationsSelect,
      },
    });

    if (!race) {
      return res.status(404).json({ error: 'Gara non trovata' });
    }
    
    res.json({ race: { ...withCancellationInfo(race), results: race.results.map(result => withPublicPosition(withRiderAsRaced(result))) } });

  } catch (error) {
    console.error('Errore recupero dettagli gara:', error);
    res.status(500).json({ error: 'Errore nel recupero dei dettagli della gara' });
  }
};

// GET /api/races/:raceId/results
export const getRaceResults = async (req: Request, res: Response) => {
  const { raceId } = req.params;
  const { session } = req.query;

  try {
    // Se viene specificata una sessione specifica, filtra per quella
    // Parametro ?session= → sessione salvata. Le qualifiche della gara hanno un endpoint dedicato.
    const sessionsByParam: Record<string, string> = {
      race: 'RACE',
      sprint: 'SPRINT',
      fp1: 'FP1',
      fp2: 'FP2',
      fp3: 'FP3',
      pr: 'PR',
      spq: 'SPRINT_QUALIFYING',
    };
    let sessionFilter: any = { in: Object.values(sessionsByParam) };
    
    if (session) {
      const sessionType = sessionsByParam[String(session).toLowerCase()];
      if (!sessionType) {
        return res.status(400).json({ error: 'Sessione non valida' });
      }
      sessionFilter = sessionType;
    }

    const results = await prisma.raceResult.findMany({
      where: {
        raceId,
        session: sessionFilter
      },
      include: {
        rider: {
          select: {
            id: true,
            name: true,
            number: true,
            team: true,
            category: true,
            nationality: true,
            photoUrl: true,
          },
        },
      },
      orderBy: [
        { position: 'asc' },
      ],
    });

    // Organizza i risultati per sessione e categoria
    const resultsBySession = results.reduce((acc: any, result) => {
      const sess = result.session;
      const cat = result.category;
      if (!acc[sess]) {
        acc[sess] = {};
      }
      if (!acc[sess][cat]) {
        acc[sess][cat] = [];
      }
      
      // Formatta il risultato con il campo bestLap nel formato corretto
      const formattedResult = {
        ...withPublicPosition(withRiderAsRaced(result)),
        bestLap: result.bestLap ? 
          (typeof result.bestLap === 'object' ? result.bestLap : { time: result.bestLap, number: null }) : 
          null
      };
      
      acc[sess][cat].push(formattedResult);
      return acc;
    }, {});

    res.json({
      results: resultsBySession,
      total: results.length,
    });
  } catch (error) {
    console.error('Errore recupero risultati gara:', error);
    res.status(500).json({ error: 'Errore nel recupero dei risultati' });
  }
};

// GET /api/races/calendar/:year
export const getRaceCalendar = async (req: Request, res: Response) => {
  const { year } = req.params;
  const season = parseInt(year);

  if (isNaN(season)) {
    return res.status(400).json({ error: 'Anno non valido' });
  }

  try {
    const races = await prisma.race.findMany({
      where: { season },
      orderBy: { round: 'asc' },
      include: {
        _count: { select: { results: true } },
        // Vincitore della gara MotoGP, mostrato nelle card delle gare concluse
        results: {
          where: { session: 'RACE', position: 1, category: 'MOTOGP' },
          select: { number: true, rider: { select: { name: true, number: true } } },
          take: 1,
        },
        cancellations: cancellationsSelect,
      },
    });

    const calendar = races.map(race => ({
      ...withCancellationInfo(race),
      hasResults: race._count.results > 0,
      motogpWinner: race.results[0]
        ? { ...race.results[0].rider, number: race.results[0].number ?? race.results[0].rider.number }
        : null,
      results: undefined,
      _count: undefined,
    }));

    res.json({ 
      season,
      races: calendar,
      total: calendar.length,
    });
  } catch (error) {
    console.error('Errore recupero calendario:', error);
    res.status(500).json({ error: 'Errore nel recupero del calendario' });
  }
};

// GET /api/races/:raceId/qualifying
export const getQualifyingResults = async (req: Request, res: Response) => {
  const { raceId } = req.params;

  try {
    const results = await prisma.raceResult.findMany({
      where: {
        raceId,
        session: 'QUALIFYING',
      },
      include: {
        rider: {
          select: {
            id: true,
            name: true,
            number: true,
            team: true,
            category: true,
            nationality: true,
            photoUrl: true,
          },
        },
      },
      orderBy: [
        { position: 'asc' },
      ],
    });

    // Raggruppa per categoria
    const resultsByCategory = results.reduce((acc: any, result) => {
      const cat = result.category;
      if (!acc[cat]) {
        acc[cat] = [];
      }
      acc[cat].push(withPublicPosition(withRiderAsRaced(result)));
      return acc;
    }, {});

    res.json({
      results: resultsByCategory,
      total: results.length,
    });
  } catch (error) {
    console.error('Errore recupero risultati qualifiche:', error);
    res.status(500).json({ error: 'Errore nel recupero dei risultati delle qualifiche' });
  }
};

export const getLatestRace = async (req: Request, res: Response) => {
  try {
    const now = new Date();

    const lastRace = await prisma.race.findFirst({
      // Uso endDate
      where: { endDate: { lte: now } },
      orderBy: { gpDate: 'desc' },
    });

    const nextRace = await prisma.race.findFirst({
      // Uso endDate
      where: { endDate: { gte: now } },
      orderBy: { gpDate: 'asc' },
    });

    let raceToSync = null;

    if (lastRace && nextRace) {
      const diffLast = now.getTime() - lastRace.gpDate.getTime();
      const diffNext = nextRace.gpDate.getTime() - now.getTime();
      raceToSync = diffLast < diffNext ? lastRace : nextRace;
    } else {
      raceToSync = lastRace || nextRace;
    }
    
    if (!raceToSync) {
      return res.status(404).json({ message: "Nessuna gara rilevante trovata." });
    }

    return res.json(raceToSync);
  } catch (error) {
    console.error("[CRON-HELPER] Errore nel recuperare la gara corrente/rilevante:", error);
    return res.status(500).json({ error: "Errore interno del server." });
  }
};

export const getLastCompletedRace = async (req: Request, res: Response) => {
  const lastRace = await prisma.race.findFirst({
    // Uso endDate
    where: { endDate: { lt: new Date() } },
    orderBy: { gpDate: 'desc' },
  });
  
  if (!lastRace) {
    return res.status(404).json({ message: "Nessuna gara completata trovata." });
  }
  return res.json(lastRace);
};

// GET /api/races/is-race-weekend
export const checkIsRaceWeekend = async (req: Request, res: Response) => {
  try {
    const result = await raceWeekendDetector.isRaceWeekend();
    
    res.json({
      isRaceWeekend: result.isRaceWeekend,
      raceId: result.raceId || null,
      raceName: result.race?.name || null,
      raceDate: result.race?.gpDate || null,
      circuit: result.race?.circuit || null,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Errore nel controllo race weekend:', error);
    res.status(500).json({ 
      error: 'Errore nel controllo del weekend di gara',
      isRaceWeekend: false 
    });
  }
};

// GET /api/races/latest-scores-status
// Riepilogo "La tua giornata" per le squadre dell'utente nell'ultima gara conclusa:
// resta visibile dalla fine del weekend fino all'inizio del weekend successivo
export const getLatestRaceScoresStatus = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId;
    const now = new Date();

    // 1. Ultima gara il cui weekend è finito
    const lastRace = await prisma.race.findFirst({
      where: { endDate: { lt: now } },
      orderBy: { endDate: 'desc' },
    });

    if (!lastRace) {
      return res.json({ hasNewScores: false, summaries: [] });
    }

    // 2. Se è già iniziato il weekend successivo il riepilogo non serve più
    const nextWeekendStarted = await prisma.race.findFirst({
      where: { startDate: { gt: lastRace.endDate, lte: now } },
      select: { id: true },
    });

    if (nextWeekendStarted) {
      return res.json({ hasNewScores: false, summaries: [] });
    }

    // 3. Punteggi dell'utente per QUESTA gara, uno per lega
    const userScores = await prisma.teamScore.findMany({
      where: { raceId: lastRace.id, team: { userId } },
      include: {
        team: {
          select: { id: true, name: true, leagueId: true, league: { select: { name: true } } },
        },
      },
    });

    const summaries = await Promise.all(userScores.map(async score => {
      const standings = await loadLeagueStandings(prisma, score.team.leagueId);
      const standing = standings.find(team => team.teamId === score.teamId);

      return {
        leagueId: score.team.leagueId,
        leagueName: score.team.league.name,
        teamId: score.team.id,
        teamName: score.team.name,
        points: score.totalPoints,
        position: standing?.position ?? null,
        positionChange: standing?.positionChange ?? null,
        teamsCount: standings.length,
        ...pickBestAndWorst(score.riderScores),
      };
    }));

    res.json({
      lastRaceId: lastRace.id,
      lastRaceName: lastRace.name,
      hasNewScores: summaries.length > 0,
      summaries,
    });

  } catch (error) {
    console.error('Errore nel controllo dei punteggi recenti:', error);
    res.status(500).json({ error: 'Errore interno' });
  }
};

// GET /api/races/my-scores/:year - Punti delle squadre dell'utente per ogni gara della stagione
export const getMyRaceScores = async (req: AuthRequest, res: Response) => {
  const season = parseInt(req.params.year);

  if (isNaN(season)) {
    return res.status(400).json({ error: 'Anno non valido' });
  }

  try {
    const scores = await prisma.teamScore.findMany({
      where: { team: { userId: req.userId }, race: { season } },
      select: {
        raceId: true,
        totalPoints: true,
        team: { select: { leagueId: true, league: { select: { name: true } } } },
      },
    });

    res.json({
      scores: scores.map(score => ({
        raceId: score.raceId,
        leagueId: score.team.leagueId,
        leagueName: score.team.league.name,
        points: score.totalPoints,
      })),
    });
  } catch (error) {
    console.error('Errore recupero punti utente:', error);
    res.status(500).json({ error: 'Errore nel recupero dei tuoi punti' });
  }
};

// GET /api/races/:raceId/stats - Statistiche del GP per categoria e riepilogo Fanta
export const getRaceStats = async (req: Request, res: Response) => {
  const { raceId } = req.params;

  try {
    const race = await prisma.race.findUnique({
      where: { id: raceId },
      select: { id: true, name: true, season: true, round: true, gpDate: true },
    });
    if (!race) {
      return res.status(404).json({ error: 'Gara non trovata' });
    }

    const results: RaceStatsResult[] = (await prisma.raceResult.findMany({
      where: { raceId, session: { in: ['RACE', 'SPRINT', 'QUALIFYING'] } },
      select: {
        riderId: true, session: true, position: true, status: true, time: true, totalLaps: true, points: true,
        category: true, team: true, number: true, gapFirst: true, lapsBehind: true,
        rider: { select: { name: true, number: true } },
      },
    })).map(result => ({
      riderId: result.riderId,
      name: result.rider.name.trim(),
      number: result.number ?? result.rider.number,
      team: result.team,
      category: result.category,
      session: result.session as RaceStatsResult['session'],
      position: withPublicPosition(result).position,
      status: result.status,
      time: result.time,
      totalLaps: result.totalLaps,
      points: result.points,
      gapFirst: result.gapFirst,
      lapsBehind: result.lapsBehind,
    }));

    // Condizioni, giro più veloce e record della pista di gara, Sprint e qualifica
    const reports = await prisma.sessionReport.findMany({
      where: { raceId },
      include: { fastestLapRider: { select: { id: true, name: true } } },
    });
    const reportFor = (category: string, session: string) => {
      const report = reports.find(item => item.category === category && item.session === session);
      if (!report) return null;
      const { id, raceId: _raceId, category: _category, session: _session, updatedAt, fastestLapRiderId, fastestLapRider, ...rest } = report;
      return { ...rest, fastestLapRider: fastestLapRider ? { id: fastestLapRider.id, name: fastestLapRider.name.trim() } : null };
    };

    // Punti mondiali di gare e Sprint fino a questo GP (compreso) e fino a quello prima
    const standingRows = await prisma.$queryRaw<Array<{
      riderId: string; category: string; name: string; before: number; after: number; winsBefore: number; winsAfter: number;
    }>>`
      SELECT rr."riderId" AS "riderId", rr."category"::text AS category, r."name" AS name,
             COALESCE(SUM(rr."points") FILTER (WHERE ra."gpDate" < ${race.gpDate}), 0)::int AS before,
             COALESCE(SUM(rr."points"), 0)::int AS after,
             COUNT(*) FILTER (WHERE rr."session" = 'RACE' AND rr."position" = 1 AND rr."status" = 'FINISHED' AND ra."gpDate" < ${race.gpDate})::int AS "winsBefore",
             COUNT(*) FILTER (WHERE rr."session" = 'RACE' AND rr."position" = 1 AND rr."status" = 'FINISHED')::int AS "winsAfter"
      FROM "RaceResult" rr
      JOIN "Race" ra ON ra."id" = rr."raceId"
      JOIN "Rider" r ON r."id" = rr."riderId"
      WHERE ra."season" = ${race.season} AND ra."gpDate" <= ${race.gpDate} AND rr."session" IN ('RACE', 'SPRINT')
      GROUP BY rr."riderId", rr."category", r."name"`;

    const categories = Object.fromEntries(
      ['MOTOGP', 'MOTO2', 'MOTO3'].map(category => {
        const categoryResults = results.filter(result => result.category === category);
        const hasRace = categoryResults.some(result => result.session === 'RACE');
        return [category, hasRace
          ? {
              ...buildCategoryRaceStats(categoryResults),
              conditions: {
                race: reportFor(category, 'RACE'),
                sprint: reportFor(category, 'SPRINT'),
                qualifying: reportFor(category, 'QUALIFYING'),
              },
              standings: standingsAfterRace(
                standingRows.filter(row => row.category === category).map(row => ({ ...row, name: row.name.trim() }))
              ),
            }
          : null];
      })
    );

    // Fanta della giornata, su tutte le leghe: le formazioni che hanno preso punti, comprese quelle
    // ripetute in automatico (per molte squadre sono la maggioranza)
    const [picks, lineups, chosenLineups, teamScores] = await Promise.all([
      prisma.lineupRider.findMany({
        where: { lineup: { raceId } },
        select: { riderId: true, predictedPosition: true },
      }),
      prisma.raceLineup.count({ where: { raceId } }),
      prisma.raceLineup.count({ where: { raceId, isFallback: false } }),
      prisma.teamScore.findMany({ where: { raceId, session: 'RACE' }, select: { totalPoints: true, riderScores: true } }),
    ]);
    const finishByRider = new Map(
      results
        .filter(result => result.session === 'RACE')
        .map(result => [result.riderId, result.status === 'FINISHED' ? result.position : null])
    );
    const fanta = fantaRoundSummary(
      picks.map(pick => ({
        predicted: pick.predictedPosition,
        actual: finishByRider.get(pick.riderId) ?? null,
      })),
      lineups,
      teamScores.map(score => score.totalPoints)
    );

    // Scelta migliore e peggiore della giornata tra tutti i piloti schierati, dai punteggi salvati
    const { bestPick, worstPick } = pickBestAndWorst(teamScores.flatMap(score =>
      Array.isArray(score.riderScores) ? score.riderScores : []
    ));

    res.json({ race, categories, fanta: { ...fanta, chosenLineups, bestPick, worstPick } });
  } catch (error) {
    console.error('Errore recupero statistiche gara:', error);
    res.status(500).json({ error: 'Errore nel recupero delle statistiche della gara' });
  }
};
