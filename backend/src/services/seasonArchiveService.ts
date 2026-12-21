import type { Prisma, PrismaClient } from '@prisma/client';
import { buildLeagueStandings, LeagueStanding, seasonScoresWhere, StandingTeamInput } from './standingsService';

// Riga della classifica finale salvata nell'archivio
export interface ArchivedStanding {
  position: number;
  teamId: string;
  teamName: string;
  userId: string;
  userName: string;
  totalPoints: number;
  gamesPlayed: number;
}

// Rosa di una squadra a fine stagione
export interface ArchivedRoster {
  teamId: string;
  teamName: string;
  userName: string;
  riders: Array<{
    riderId: string;
    name: string;
    number: number;
    category: string;
    purchasePrice: number;
  }>;
}

export interface SeasonArchiveTeamInput extends StandingTeamInput {
  riders: Array<{
    riderId: string;
    purchasePrice: number;
    rider: {
      name: string;
      number: number;
      category: string;
    };
  }>;
}

export interface SeasonArchiveSnapshot {
  standings: ArchivedStanding[];
  rosters: ArchivedRoster[];
  racesScored: number;
}

export class SeasonArchiveError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'SeasonArchiveError';
  }
}

const toArchivedStanding = (standing: LeagueStanding): ArchivedStanding => ({
  position: standing.position,
  teamId: standing.teamId,
  teamName: standing.teamName,
  userId: standing.userId,
  userName: standing.userName,
  totalPoints: standing.totalPoints,
  gamesPlayed: standing.gamesPlayed
});

// I punteggi passati devono essere già limitati alla stagione da archiviare
export const buildSeasonArchiveSnapshot = (
  teams: readonly SeasonArchiveTeamInput[]
): SeasonArchiveSnapshot => {
  const standings = buildLeagueStandings(teams).map(toArchivedStanding);
  const teamOrder = new Map(standings.map(standing => [standing.teamId, standing.position]));

  const rosters = [...teams]
    .sort((a, b) => (teamOrder.get(a.id) ?? 0) - (teamOrder.get(b.id) ?? 0))
    .map(team => ({
      teamId: team.id,
      teamName: team.name,
      userName: team.user.username,
      riders: team.riders
        .map(teamRider => ({
          riderId: teamRider.riderId,
          name: teamRider.rider.name,
          number: teamRider.rider.number,
          category: teamRider.rider.category,
          purchasePrice: teamRider.purchasePrice
        }))
        .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name))
    }));

  const racesScored = new Set(teams.flatMap(team => team.scores.map(score => score.raceId))).size;

  return { standings, rosters, racesScored };
};

// Stagione delle prossime gare: a dicembre è già quella dell'anno dopo, se il calendario è importato
export const resolveActiveSeason = async (prisma: PrismaClient, now: Date = new Date()) => {
  const nextRace = await prisma.race.findFirst({
    where: { endDate: { gte: now } },
    orderBy: { gpDate: 'asc' },
    select: { season: true }
  });
  return nextRace?.season ?? now.getFullYear();
};

interface ArchiveOptions {
  startDate?: Date;
  endDate?: Date;
  now?: Date;
}

// Chiude la stagione corrente della lega: salva classifica e rose, svuota il mercato
// e passa alla stagione successiva. Punteggi e formazioni restano nel database.
export const archiveLeagueSeason = async (
  prisma: PrismaClient,
  leagueId: string,
  { startDate, endDate, now = new Date() }: ArchiveOptions = {}
) => prisma.$transaction(async (tx: Prisma.TransactionClient) => {
  const league = await tx.league.findUnique({
    where: { id: leagueId },
    select: { currentSeason: true, scoringRules: true, budget: true }
  });
  if (!league) throw new SeasonArchiveError('Lega non trovata.', 404);

  const season = league.currentSeason;

  const existing = await tx.leagueSeasonArchive.findUnique({
    where: { leagueId_season: { leagueId, season } },
    select: { id: true }
  });
  if (existing) throw new SeasonArchiveError(`La stagione ${season} è già archiviata.`, 409);

  const racesLeft = await tx.race.count({ where: { season, endDate: { gte: now } } });
  if (racesLeft > 0) {
    throw new SeasonArchiveError(
      `La stagione ${season} non è finita: mancano ancora ${racesLeft} GP.`,
      409
    );
  }

  const teams = await tx.team.findMany({
    where: { leagueId },
    select: {
      id: true,
      name: true,
      userId: true,
      startingPoints: true,
      user: { select: { username: true } },
      riders: {
        select: {
          riderId: true,
          purchasePrice: true,
          rider: { select: { name: true, number: true, category: true } }
        }
      },
      scores: {
        where: seasonScoresWhere(season),
        select: { totalPoints: true, raceId: true, race: { select: { gpDate: true } } }
      }
    }
  });

  const snapshot = buildSeasonArchiveSnapshot(teams);

  const archive = await tx.leagueSeasonArchive.create({
    data: {
      leagueId,
      season,
      racesScored: snapshot.racesScored,
      standings: snapshot.standings as unknown as Prisma.InputJsonValue,
      rosters: snapshot.rosters as unknown as Prisma.InputJsonValue,
      scoringRules: (league.scoringRules ?? {}) as Prisma.InputJsonValue,
      budget: league.budget
    }
  });

  const teamIds = teams.map(team => team.id);
  if (teamIds.length > 0) {
    // Le rose si svuotano per il nuovo mercato: il budget torna pieno
    await tx.teamRider.deleteMany({ where: { teamId: { in: teamIds } } });
    await tx.team.updateMany({ where: { leagueId }, data: { startingPoints: 0 } });
  }
  await tx.leagueRider.deleteMany({ where: { leagueId } });

  const nextSeason = season + 1;
  await tx.league.update({
    where: { id: leagueId },
    data: {
      currentSeason: nextSeason,
      teamsLocked: false,
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {})
    }
  });

  return { archive, nextSeason };
});
