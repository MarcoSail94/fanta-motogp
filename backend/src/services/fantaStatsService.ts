// Statistiche del Fanta, per una lega e per un utente, calcolate dai punteggi di giornata salvati.
// Vince chi fa meno punti: qui "migliore" vuol sempre dire "più basso".
import type { Category, Prisma, PrismaClient } from '@prisma/client';
import { average } from './riderStatsService';
import type { ArchivedStanding } from './seasonArchiveService';
import { buildLeagueStandings, keepSeasonScores } from './standingsService';

const CATEGORIES: readonly Category[] = ['MOTOGP', 'MOTO2', 'MOTO3'];
const TOP_RIDERS = 3;

export interface FantaScoreInput {
  raceId: string;
  totalPoints: number;
  riderScores: unknown;
  race: { name: string; round: number; season: number; gpDate: Date };
}

export interface FantaTeamInput {
  id: string;
  name: string;
  userId: string;
  startingPoints: number;
  user: { username: string };
  // GP con una formazione, scelta a mano o ripetuta in automatico
  lineups: Array<{ raceId: string }>;
  scores: FantaScoreInput[];
}

export interface FantaLeagueInput {
  id: string;
  name: string;
  currentSeason: number;
  teams: FantaTeamInput[];
  seasonArchives: Array<{ season: number; standings: unknown }>;
}

type CategoryPoints = Partial<Record<Category, number>>;

// Punteggio di una squadra in una giornata
interface RoundEntry {
  teamId: string;
  teamName: string;
  points: number;
  position: number;
  // Senza formazione il punteggio è una penalità: non dice niente sui piloti e sulle scelte
  hasLineup: boolean;
  // Una categoria con la gara annullata non c'è
  byCategory: CategoryPoints;
  riders: Array<{ name: string; category: Category; points: number }>;
}

interface LeagueRound {
  raceId: string;
  name: string;
  round: number;
  season: number;
  gpDate: Date;
  entries: RoundEntry[];
}

// Una giornata vista da una squadra
interface PlayedRound {
  round: LeagueRound;
  entry: RoundEntry;
}

const readRiderScores = (riderScores: unknown): any[] =>
  Array.isArray(riderScores) ? riderScores.filter(score => score && typeof score.points === 'number') : [];

// Le giornate di una lega in ordine di data. A pari punti la posizione è la stessa
const buildRounds = (teams: readonly FantaTeamInput[]): LeagueRound[] => {
  const rounds = new Map<string, LeagueRound>();

  for (const team of teams) {
    const lineups = new Set(team.lineups.map(lineup => lineup.raceId));

    for (const { raceId, race, totalPoints, riderScores } of team.scores) {
      const counted = readRiderScores(riderScores).filter(score => !score.excluded);
      const byCategory: CategoryPoints = {};
      for (const { riderCategory, points } of counted) {
        const category = riderCategory as Category;
        byCategory[category] = (byCategory[category] ?? 0) + points;
      }

      const hasLineup = lineups.has(raceId);
      const round = rounds.get(raceId) ?? { raceId, ...race, name: race.name.trim(), entries: [] };
      round.entries.push({
        teamId: team.id,
        teamName: team.name,
        points: totalPoints,
        position: 0,
        hasLineup,
        byCategory,
        riders: hasLineup
          ? counted.filter(score => !score.missing).map(score => ({ name: score.rider, category: score.riderCategory, points: score.points }))
          : [],
      });
      rounds.set(raceId, round);
    }
  }

  for (const { entries } of rounds.values()) {
    for (const entry of entries) {
      entry.position = 1 + entries.filter(other => other.points < entry.points).length;
    }
  }

  return [...rounds.values()].sort((a, b) => a.gpDate.getTime() - b.gpDate.getTime());
};

const roundsOf = (rounds: readonly LeagueRound[], teamId: string): PlayedRound[] =>
  rounds.flatMap(round => round.entries.filter(entry => entry.teamId === teamId).map(entry => ({ round, entry })));

const isWin = ({ round, entry }: PlayedRound) => entry.position === 1 && round.entries.length > 1;

// Un podio ha senso solo se qualcuno ne resta fuori
const isPodium = ({ round, entry }: PlayedRound) => entry.position <= 3 && round.entries.length > 3;

const averagePoints = (played: readonly PlayedRound[]) => average(played.map(({ entry }) => entry.points));

// Giornata migliore e peggiore. Con una categoria annullata si fanno meno punti: non vale come record
const findRecords = (played: readonly PlayedRound[]) => {
  const complete = played.filter(({ entry }) => CATEGORIES.every(category => entry.byCategory[category] !== undefined));
  if (complete.length === 0) return { best: null, worst: null };

  return {
    best: complete.reduce((a, b) => (b.entry.points < a.entry.points ? b : a)),
    worst: complete.reduce((a, b) => (b.entry.points > a.entry.points ? b : a)),
  };
};

export interface RiderAverage {
  name: string;
  teamName: string;
  rounds: number;
  average: number;
}

// I piloti con la media più bassa di ogni categoria. Serve qualche giornata in campo, altrimenti
// vincerebbe chi ha corso bene una volta sola: un terzo delle giornate, al massimo cinque
const rankRiders = (played: readonly PlayedRound[], roundsPlayed: number) => {
  const minRounds = Math.min(5, Math.ceil(roundsPlayed / 3));
  const riders = new Map<string, { name: string; category: Category; teamName: string; points: number[] }>();

  for (const { entry } of played) {
    for (const { name, category, points } of entry.riders) {
      const key = `${category} ${name}`;
      const rider = riders.get(key) ?? { name, category, teamName: entry.teamName, points: [] };
      rider.points.push(points);
      // Se durante la stagione cambia squadra, conta l'ultima
      rider.teamName = entry.teamName;
      riders.set(key, rider);
    }
  }

  return {
    minRounds,
    byCategory: CATEGORIES.map(category => ({
      category,
      riders: [...riders.values()]
        .filter(rider => rider.category === category && rider.points.length >= minRounds)
        .map(({ name, teamName, points }): RiderAverage => ({ name, teamName, rounds: points.length, average: average(points)! }))
        .sort((a, b) => a.average - b.average || b.rounds - a.rounds || a.name.localeCompare(b.name))
        .slice(0, TOP_RIDERS),
    })),
  };
};

// Statistiche di una stagione della lega: i punteggi devono essere già solo quelli della stagione
export const buildLeagueStats = (teams: readonly FantaTeamInput[]) => {
  const rounds = buildRounds(teams);

  return {
    roundsPlayed: rounds.length,
    // Chi ha vinto ogni giornata, dalla più recente. Con una squadra sola non c'è un vincitore
    winners: rounds
      .filter(round => round.entries.length > 1)
      .map(({ raceId, name, round, entries }) => {
        const winners = entries.filter(entry => entry.position === 1);
        const others = entries.filter(entry => entry.position > 1).map(entry => entry.points);
        return {
          raceId,
          name,
          round,
          points: winners[0].points,
          teams: winners.map(({ teamId, teamName }) => ({ teamId, teamName })),
          // Vantaggio sul secondo: non c'è a pari merito
          margin: winners.length === 1 ? Math.min(...others) - winners[0].points : null,
        };
      })
      .reverse(),
    teams: teams
      .map(team => {
        const played = roundsOf(rounds, team.id);
        const { best, worst } = findRecords(played);
        return {
          teamId: team.id,
          teamName: team.name,
          userId: team.userId,
          userName: team.user.username,
          rounds: played.length,
          wins: played.filter(isWin).length,
          average: averagePoints(played),
          best: best?.entry.points ?? null,
          worst: worst?.entry.points ?? null,
          byCategory: Object.fromEntries(CATEGORIES.map(category => [
            category,
            average(played.flatMap(({ entry }) => entry.byCategory[category] ?? [])),
          ])) as Record<Category, number | null>,
        };
      })
      .filter(team => team.rounds > 0)
      .sort((a, b) => b.wins - a.wins || a.average! - b.average! || a.teamName.localeCompare(b.teamName)),
    riders: rankRiders(rounds.flatMap(round => round.entries.map(entry => ({ round, entry }))), rounds.length),
  };
};

// Punti in meno degli avversari in ogni categoria, giornata per giornata (positivo = fa meglio).
// Conta solo chi aveva una formazione: la penalità di chi non gioca falserebbe il confronto
const compareWithRivals = (played: readonly PlayedRound[]) =>
  CATEGORIES.map(category => ({
    category,
    advantage: average(played.flatMap(({ round, entry }) => {
      const own = entry.byCategory[category];
      const rivals = round.entries
        .filter(rival => rival.hasLineup && rival.teamId !== entry.teamId)
        .flatMap(rival => rival.byCategory[category] ?? []);
      if (!entry.hasLineup || own === undefined || rivals.length === 0) return [];
      return [rivals.reduce((sum, points) => sum + points, 0) / rivals.length - own];
    })),
  }));

// Classifica di una stagione: quella finale se è archiviata, altrimenti quella della pagina della lega.
// I punti di partenza sono della stagione in corso: in una stagione passata mai archiviata non valgono
const seasonStandings = (league: FantaLeagueInput, season: number, teams: readonly FantaTeamInput[]) => {
  const archive = league.seasonArchives.find(entry => entry.season === season);
  if (archive) return archive.standings as ArchivedStanding[];
  if (season === league.currentSeason) return buildLeagueStandings(teams);
  return buildLeagueStandings(teams.filter(team => team.scores.length > 0).map(team => ({ ...team, startingPoints: 0 })));
};

// Una stagione si apre nella lega archiviando la precedente: prima, i suoi punteggi non contano
const isOpenSeason = (season: number, currentSeason: number) => season <= currentSeason;

// Tutte le leghe e tutte le stagioni di un utente
export const buildUserStats = (userId: string, leagues: readonly FantaLeagueInput[]) => {
  const seasons = leagues.flatMap(league => {
    const myTeam = league.teams.find(team => team.userId === userId);
    if (!myTeam) return [];

    return [...new Set(myTeam.scores.map(score => score.race.season))]
      .filter(season => isOpenSeason(season, league.currentSeason))
      .map(season => {
        const teams = keepSeasonScores(league.teams, season);
        const standings = seasonStandings(league, season, teams);
        return {
          league,
          season,
          played: roundsOf(buildRounds(teams), myTeam.id),
          standing: standings.find(standing => standing.teamId === myTeam.id) ?? null,
          teamsCount: standings.length,
        };
      });
  });

  const rows = seasons
    .map(({ league, season, played, standing, teamsCount }) => ({
      leagueId: league.id,
      leagueName: league.name,
      season,
      position: standing?.position ?? null,
      teamsCount,
      points: standing?.totalPoints ?? null,
      rounds: played.length,
      wins: played.filter(isWin).length,
      average: averagePoints(played),
      isFinal: league.seasonArchives.some(archive => archive.season === season),
    }))
    .sort((a, b) => b.season - a.season || a.leagueName.localeCompare(b.leagueName));

  // Il primo posto in una lega con una squadra sola non è un risultato
  const contested = rows.filter(row => row.position !== null && row.teamsCount > 1);
  const played = seasons.flatMap(season => season.played);
  const leagueOfRound = new Map(seasons.flatMap(({ league, played: rounds }) => rounds.map(({ round }) => [round, league.name] as const)));
  const { best, worst } = findRecords(played);
  const toRecord = ({ round, entry }: PlayedRound) => ({
    raceId: round.raceId,
    name: round.name,
    season: round.season,
    leagueName: leagueOfRound.get(round)!,
    points: entry.points,
    position: entry.position,
    teamsCount: round.entries.length,
  });

  return {
    rounds: played.length,
    // GP diversi: la stessa gara in due leghe vale una volta
    races: new Set(played.map(({ round }) => round.raceId)).size,
    wins: played.filter(isWin).length,
    podiums: played.filter(isPodium).length,
    titles: contested.filter(row => row.isFinal && row.position === 1).length,
    average: averagePoints(played),
    // A pari posizione vale di più quella con più squadre, poi la più recente
    bestSeason: contested
      .sort((a, b) => a.position! - b.position! || b.teamsCount - a.teamsCount || b.season - a.season)[0] ?? null,
    bestRound: best && toRecord(best),
    worstRound: worst && worst !== best ? toRecord(worst) : null,
    categories: compareWithRivals(played),
    riders: rankRiders(played, played.length),
    seasons: rows,
  };
};

const teamSelect = (scoresWhere: Prisma.TeamScoreWhereInput) => ({
  id: true,
  name: true,
  userId: true,
  startingPoints: true,
  user: { select: { username: true } },
  lineups: { select: { raceId: true } },
  scores: {
    where: { session: 'RACE', ...scoresWhere },
    select: {
      raceId: true,
      totalPoints: true,
      riderScores: true,
      race: { select: { name: true, round: true, season: true, gpDate: true } },
    },
  },
}) satisfies Prisma.TeamSelect;

// Il dettaglio dei punteggi ha solo il nome del pilota: l'id serve per aprire la sua scheda
const withRiderIds = async (prisma: PrismaClient, { minRounds, byCategory }: ReturnType<typeof rankRiders>) => {
  const names = byCategory.flatMap(({ riders }) => riders.map(rider => rider.name));
  const found = await prisma.rider.findMany({ where: { name: { in: names } }, select: { id: true, name: true } });
  const ids = new Map(found.map(rider => [rider.name, rider.id]));

  return {
    minRounds,
    byCategory: byCategory.map(({ category, riders }) => ({
      category,
      riders: riders.map(rider => ({ ...rider, riderId: ids.get(rider.name) ?? null })),
    })),
  };
};

// Senza una stagione richiesta: quella in corso, o l'ultima giocata finché la nuova non parte
export const loadLeagueStats = async (prisma: PrismaClient, leagueId: string, requestedSeason?: number) => {
  const { currentSeason } = await prisma.league.findUniqueOrThrow({ where: { id: leagueId }, select: { currentSeason: true } });
  const scoredRaces = await prisma.race.findMany({
    where: { teamScores: { some: { team: { leagueId } } } },
    distinct: ['season'],
    orderBy: { season: 'desc' },
    select: { season: true },
  });
  const seasons = scoredRaces.map(race => race.season).filter(season => isOpenSeason(season, currentSeason));
  const season = seasons.find(year => year === requestedSeason) ?? seasons[0] ?? null;
  if (season === null) return { season, seasons, currentSeason, stats: null };

  const teams = await prisma.team.findMany({ where: { leagueId }, select: teamSelect({ race: { season } }) });
  const stats = buildLeagueStats(teams);
  return { season, seasons, currentSeason, stats: { ...stats, riders: await withRiderIds(prisma, stats.riders) } };
};

export const loadUserStats = async (prisma: PrismaClient, userId: string) => {
  const [leaguesCount, leagues] = await Promise.all([
    prisma.leagueMember.count({ where: { userId } }),
    prisma.league.findMany({
      where: { teams: { some: { userId } } },
      select: {
        id: true,
        name: true,
        currentSeason: true,
        seasonArchives: { select: { season: true, standings: true } },
        teams: { select: teamSelect({}) },
      },
    }),
  ]);
  const stats = buildUserStats(userId, leagues);

  return { leagues: leaguesCount, teams: leagues.length, ...stats, riders: await withRiderIds(prisma, stats.riders) };
};
