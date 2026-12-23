// backend/src/controllers/leaguesController.ts
import { Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { validationResult } from 'express-validator';
import crypto from 'crypto';
import { AuthRequest } from '../middleware/auth';
import { loadLeagueStats } from '../services/fantaStatsService';
import { checkLeagueReadAccess } from '../services/leagueAccess';
import { buildLeagueStandings, keepSeasonScores, loadLeagueStandings, seasonScoresWhere } from '../services/standingsService';
import { archiveLeagueSeason, resolveActiveSeason, SeasonArchiveError } from '../services/seasonArchiveService';
import { getLineupDeadline } from '../services/raceWeekendWindow';
import { summarizeRaceCancellations } from '../services/raceCancellationService';
import { toPublicPosition } from '../services/resultPositions';

const prisma = new PrismaClient();

// Genera codice lega unico
const generateLeagueCode = (): string => {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
};

// GET /api/leagues/my-leagues - Le mie leghe
export const getMyLeagues = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;

    const leagues = await prisma.league.findMany({
      where: {
        members: {
          some: { userId }
        }
      },
      include: {
        _count: {
          select: { teams: true }
        },
        members: {
          where: { userId },
          select: { role: true }
        },
        teams: {
          include: {
            user: {
              select: { username: true }
            },
            scores: {
              include: {
                race: {
                  select: { gpDate: true, season: true }
                }
              }
            }
          }
        }
      }
    });

    const formattedLeagues = leagues.map(league => {
      const standings = buildLeagueStandings(keepSeasonScores(league.teams, league.currentSeason));
      const userTeam = standings.find(team => team.userId === userId);
      const userPosition = userTeam?.position ?? null;
      const userRole = league.members[0]?.role || 'MEMBER';

      return {
        id: league.id,
        name: league.name,
        code: league.code,
        isPrivate: league.isPrivate,
        maxTeams: league.maxTeams,
        budget: league.budget,
        currentTeams: league._count.teams,
        currentSeason: league.currentSeason,
        userPoints: userTeam?.totalPoints || 0,
        userPosition,
        role: userRole,
        isAdmin: userRole === 'ADMIN'
      };
    });

    res.json({ leagues: formattedLeagues });
  } catch (error) {
    console.error('Errore recupero leghe:', error);
    res.status(500).json({ error: 'Errore nel recupero delle leghe' });
  }
};


//GET /api/leagues/public - Leghe pubbliche
export const getPublicLeagues = async (req: AuthRequest, res: Response) => {
  try {
    const { search, page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const userId = req.userId; // Recupera l'ID utente se loggato

    const where: any = {
      isPrivate: false,
    };

    if (search) {
      where.name = {
        contains: String(search),
        mode: 'insensitive'
      };
    }
    

    let userTeamLeagueIds = new Set<string>();
    if (userId) {
      const userTeams = await prisma.team.findMany({
        where: { userId },
        select: { leagueId: true }
      });
      userTeamLeagueIds = new Set(userTeams.map(t => t.leagueId));
    }

    const [leagues, total] = await Promise.all([
      prisma.league.findMany({
        where,
        skip,
        take: Number(limit),
        include: {
          _count: {
            select: { teams: true }
          }
        },
        orderBy: {
          createdAt: 'desc'
        }
      }),
      prisma.league.count({ where })
    ]);

    const formattedLeagues = leagues.map(league => ({
      ...league,
      currentTeams: league._count.teams,
      isFull: league._count.teams >= league.maxTeams,
      hasTeam: userTeamLeagueIds.has(league.id) // Aggiunge il nuovo campo
    }));

    res.json({
      leagues: formattedLeagues,
      pagination: {
        page: Number(page),
        limit: Number(limit),
        total,
        totalPages: Math.ceil(total / Number(limit))
      }
    });
  } catch (error) {
    console.error('Errore recupero leghe pubbliche:', error);
    res.status(500).json({ error: 'Errore nel recupero delle leghe pubbliche' });
  }
};

// GET /api/leagues/:id - Dettaglio lega
export const getLeagueById = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.userId;

    const denied = await checkLeagueReadAccess(prisma, id, userId);
    if (denied) return res.status(denied.status).json({ error: denied.error });

    const { currentSeason } = await prisma.league.findUniqueOrThrow({
      where: { id },
      select: { currentSeason: true }
    });

    const league = await prisma.league.findUnique({
      where: { id },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, username: true, createdAt: true }
            }
          }
        },
        teams: {
          include: {
            user: {
              select: { id: true, username: true }
            },
            riders: {
              include: {
                rider: true
              }
            },
            scores: {
              where: seasonScoresWhere(currentSeason),
              include: {
                race: true
              },
              orderBy: {
                race: {
                  gpDate: 'desc'
                }
              }
            }
          }
        }
      }
    });

    if (!league) {
      return res.status(404).json({ error: 'Lega non trovata' });
    }

    const standings = buildLeagueStandings(league.teams);

    res.json({
      league: {
        ...league,
        standings,
        isMember: userId ? league.members.some(m => m.userId === userId) : false,
        isAdmin: userId ? league.members.some(m => m.userId === userId && m.role === 'ADMIN') : false
      }
    });
  } catch (error) {
    console.error('Errore recupero dettaglio lega:', error);
    res.status(500).json({ error: 'Errore nel recupero della lega' });
  }
};

// POST /api/leagues - Crea nuova lega
export const createLeague = async (req: AuthRequest, res: Response) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const userId = req.userId!;
    const { 
      name, 
      isPrivate = true, 
      maxTeams = 10, 
      budget = 1000,
      scoringRules,
      startDate,
      endDate,
      lineupVisibility
    } = req.body;

    let code = generateLeagueCode();
    let codeExists = true;
    while (codeExists) {
      const existing = await prisma.league.findUnique({ where: { code } });
      if (!existing) {
        codeExists = false;
      } else {
        code = generateLeagueCode();
      }
    }

    const currentSeason = await resolveActiveSeason(prisma);

    const league = await prisma.league.create({
      data: {
        name,
        code,
        currentSeason,
        isPrivate,
        maxTeams,
        budget,
        scoringRules: scoringRules || {},
        startDate: startDate ? new Date(startDate) : null,
        endDate: endDate ? new Date(endDate) : null,
        lineupVisibility: lineupVisibility || 'AFTER_DEADLINE',
        members: {
          create: {
            userId,
            role: 'ADMIN'
          }
        }
      },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, username: true }
            }
          }
        }
      }
    });

    res.status(201).json({
      success: true,
      league
    });
  } catch (error) {
    console.error('Errore creazione lega:', error);
    res.status(500).json({ error: 'Errore nella creazione della lega' });
  }
};

// POST /api/leagues/join - Unisciti a lega con codice
export const joinLeague = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.userId!;
    const { code } = req.body;

    if (!code) {
      return res.status(400).json({ error: 'Codice lega richiesto' });
    }

    const league = await prisma.league.findUnique({
      where: { code: code.toUpperCase() },
      include: { _count: { select: { teams: true } } }
    });

    if (!league) {
      return res.status(404).json({ error: 'Lega non trovata' });
    }

    const existingMember = await prisma.leagueMember.findUnique({
      where: { userId_leagueId: { userId, leagueId: league.id } }
    });

    if (existingMember) {
      return res.status(400).json({ error: 'Sei già membro di questa lega' });
    }

    if (league._count.teams >= league.maxTeams) {
      return res.status(400).json({ error: 'La lega è piena' });
    }

    await prisma.leagueMember.create({
      data: {
        userId,
        leagueId: league.id,
        role: 'MEMBER'
      }
    });

    res.json({
      success: true,
      message: 'Ti sei unito alla lega con successo',
      leagueId: league.id
    });
  } catch (error) {
    console.error('Errore unione lega:', error);
    res.status(500).json({ error: 'Errore nell\'unirsi alla lega' });
  }
};

// POST /api/leagues/:id/leave - Lascia lega
export const leaveLeague = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.userId!;

    const member = await prisma.leagueMember.findUnique({
      where: { userId_leagueId: { userId, leagueId: id } }
    });

    if (!member) {
      return res.status(404).json({ error: 'Non sei membro di questa lega' });
    }

    if (member.role === 'ADMIN') {
      const otherAdmins = await prisma.leagueMember.count({
        where: { leagueId: id, role: 'ADMIN', userId: { not: userId } }
      });

      if (otherAdmins === 0) {
        return res.status(400).json({ error: 'Non puoi lasciare la lega come unico amministratore' });
      }
    }

    await prisma.$transaction([
      prisma.team.deleteMany({ where: { userId, leagueId: id } }),
      prisma.leagueMember.delete({ where: { userId_leagueId: { userId, leagueId: id } } })
    ]);

    res.json({ success: true, message: 'Hai lasciato la lega con successo' });
  } catch (error) {
    console.error('Errore uscita lega:', error);
    res.status(500).json({ error: 'Errore nell\'uscire dalla lega' });
  }
};

// GET /api/leagues/:id/standings - Classifica completa lega
export const getLeagueStandings = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;

    const denied = await checkLeagueReadAccess(prisma, id, req.userId);
    if (denied) return res.status(denied.status).json({ error: denied.error });

    const standings = await loadLeagueStandings(prisma, id);

    res.json({ standings });
  } catch (error) {
    console.error('Errore recupero classifica:', error);
    res.status(500).json({ error: 'Errore nel recupero della classifica' });
  }
};

// GET /api/leagues/:id/stats?season=2026 - Statistiche della lega in una stagione
export const getLeagueStats = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const season = parseInt(String(req.query.season), 10);

  try {
    const denied = await checkLeagueReadAccess(prisma, id, req.userId);
    if (denied) return res.status(denied.status).json({ error: denied.error });

    res.json(await loadLeagueStats(prisma, id, season));
  } catch (error) {
    console.error('Errore recupero statistiche lega:', error);
    res.status(500).json({ error: 'Errore nel recupero delle statistiche della lega' });
  }
};

// GET /api/leagues/:id/race/:raceId/lineups
export const getLeagueRaceLineups = async (req: AuthRequest, res: Response) => {
  try {
    const { id: leagueId, raceId } = req.params;

    const denied = await checkLeagueReadAccess(prisma, leagueId, req.userId);
    if (denied) return res.status(denied.status).json({ error: denied.error });

    // Controlla la regola di visibilità della lega prima di verificare la deadline
    const league = await prisma.league.findUnique({
      where: { id: leagueId },
      select: { lineupVisibility: true },
    });

    if (!league) {
      return res.status(404).json({ error: 'Lega non trovata' });
    }

    const race = await prisma.race.findUnique({ where: { id: raceId }, include: { cancellations: true } });
    if (!race) {
      return res.status(404).json({ error: 'Gara non trovata' });
    }

    const deadline = getLineupDeadline(race);
    if (league.lineupVisibility === 'AFTER_DEADLINE' && new Date() < new Date(deadline)) {
      return res.status(200).json({ lineups: [], message: 'Gli schieramenti saranno visibili dopo la deadline della gara.' });
    }

    // Trova tutti i team della lega
    const teams = await prisma.team.findMany({
      where: { leagueId },
      include: {
        user: { select: { username: true } },
        scores: { where: { raceId } },
        lineups: {
          where: { raceId },
          include: {
            lineupRiders: {
              include: {
                rider: true,
              },
              orderBy: { rider: { category: 'asc' } },
            },
          },
        },
      },
    });

    // Recupera i risultati reali della gara per confrontarli
    const raceResults = await prisma.raceResult.findMany({
      where: { raceId },
    });
    const resultsMap = new Map(raceResults.map(r => [r.riderId, { position: toPublicPosition(r.position), status: r.status }]));

    const formattedLineups = teams.map(team => {
      const lineup = team.lineups[0];
      const teamScore = team.scores[0];
      const lineupRiders = lineup?.lineupRiders.map(lr => ({
        ...lr,
        actualPosition: resultsMap.get(lr.riderId)?.position,
        actualStatus: resultsMap.get(lr.riderId)?.status,
      }));

      return {
        teamId: team.id,
        teamName: team.name,
        userName: team.user.username,
        totalPoints: teamScore?.totalPoints ?? null,
        lineup: lineupRiders || [],
        riderScores: teamScore?.riderScores ?? [],
        isFallback: lineup?.isFallback,
      };
    });

    res.json({ lineups: formattedLineups, raceStatus: summarizeRaceCancellations(race.cancellations) });
  } catch (error) {
    console.error('Errore recupero schieramenti di lega:', error);
    res.status(500).json({ error: 'Errore nel recupero degli schieramenti' });
  }
};

// GET /api/leagues/mobile/:id/race/:raceId/lineups - Per la webapp
export const getLeagueRaceLineupsForWeb = async (req: AuthRequest, res: Response) => {
    try {
        const { id: leagueId, raceId } = req.params;
        const userId = req.userId!;

        const denied = await checkLeagueReadAccess(prisma, leagueId, userId);
        if (denied) return res.status(denied.status).json({ error: denied.error });

        const league = await prisma.league.findUnique({
            where: { id: leagueId },
            select: { lineupVisibility: true },
        });

        if (!league) {
            return res.status(404).json({ error: 'Lega non trovata' });
        }

        const race = await prisma.race.findUnique({ where: { id: raceId }, include: { cancellations: true } });
        if (!race) {
            return res.status(404).json({ error: 'Gara non trovata' });
        }

        const deadline = getLineupDeadline(race);
        const isDeadlinePassed = new Date() > new Date(deadline);
        const canViewAllLineups = league.lineupVisibility === 'ALWAYS_VISIBLE' || isDeadlinePassed;

        const teams = await prisma.team.findMany({
            where: { leagueId },
            include: {
                user: { select: { username: true, id: true } },
                scores: { where: { raceId } },
                lineups: {
                    where: { raceId },
                    include: {
                        lineupRiders: {
                            include: { rider: true },
                            orderBy: { rider: { category: 'asc' } },
                        },
                    },
                },
            },
        });

        const raceResults = await prisma.raceResult.findMany({
            where: { raceId },
        });
        const resultsMap = new Map(raceResults.map(r => [r.riderId, { position: toPublicPosition(r.position), status: r.status }]));

        const formattedLineups = teams.map(team => {
            const isOwnTeam = team.user.id === userId;
            const lineup = team.lineups[0];
            const teamScore = team.scores[0];

            const shouldShowLineup = canViewAllLineups || isOwnTeam;

            const lineupRiders = shouldShowLineup && lineup?.lineupRiders ? lineup.lineupRiders.map(lr => ({
                ...lr,
                actualPosition: resultsMap.get(lr.riderId)?.position,
                actualStatus: resultsMap.get(lr.riderId)?.status,
            })) : [];

            return {
                teamId: team.id,
                teamName: team.name,
                userName: team.user.username,
                totalPoints: teamScore?.totalPoints ?? null,
                lineup: lineupRiders,
                riderScores: teamScore?.riderScores ?? [],
                isFallback: lineup?.isFallback,
            };
        });

        const message = !canViewAllLineups ? 'Gli schieramenti degli avversari saranno visibili dopo la deadline della gara.' : undefined;

        res.json({ lineups: formattedLineups, message, raceStatus: summarizeRaceCancellations(race.cancellations) });

    } catch (error) {
        console.error('Errore recupero schieramenti di lega:', error);
        res.status(500).json({ error: 'Errore nel recupero degli schieramenti' });
    }
};

export const updateLeagueSettings = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const { teamsLocked, lineupVisibility } = req.body;
  const userId = req.userId!;

  try {
    const member = await prisma.leagueMember.findUnique({
      where: { userId_leagueId: { userId, leagueId: id } },
    });

    if (!member || member.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Solo gli amministratori possono modificare le impostazioni.' });
    }

    const updatedLeague = await prisma.league.update({
      where: { id },
      data: {
        teamsLocked,
        lineupVisibility,
      },
    });

    res.json({ success: true, league: updatedLeague });
  } catch (error) {
    res.status(500).json({ error: 'Errore durante l\'aggiornamento delle impostazioni.' });
  }
};

// POST /api/leagues/:id/archive-season - Archivia la stagione corrente e apre la successiva
export const archiveSeason = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const userId = req.userId!;
  const { startDate, endDate } = req.body;

  try {
    const member = await prisma.leagueMember.findUnique({
      where: { userId_leagueId: { userId, leagueId: id } },
    });

    if (!member || member.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Solo gli amministratori della lega possono archiviare la stagione.' });
    }

    const { archive, nextSeason } = await archiveLeagueSeason(prisma, id, {
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined,
    });

    res.json({
      success: true,
      archivedSeason: archive.season,
      currentSeason: nextSeason,
      message: `Stagione ${archive.season} archiviata. Il mercato per il ${nextSeason} è aperto.`
    });
  } catch (error) {
    if (error instanceof SeasonArchiveError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Errore archiviazione stagione:', error);
    res.status(500).json({ error: 'Errore durante l\'archiviazione della stagione.' });
  }
};

// GET /api/leagues/:id/seasons - Stagioni archiviate della lega (albo d'oro)
export const getLeagueSeasons = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  try {
    const denied = await checkLeagueReadAccess(prisma, id, req.userId);
    if (denied) return res.status(denied.status).json({ error: denied.error });

    const archives = await prisma.leagueSeasonArchive.findMany({
      where: { leagueId: id },
      orderBy: { season: 'desc' },
      select: { season: true, archivedAt: true, racesScored: true, standings: true }
    });

    res.json({
      seasons: archives.map(({ standings, ...archive }) => {
        const rows = Array.isArray(standings) ? standings as any[] : [];
        return { ...archive, teamsCount: rows.length, champion: rows[0] ?? null };
      })
    });
  } catch (error) {
    console.error('Errore recupero stagioni archiviate:', error);
    res.status(500).json({ error: 'Errore nel recupero delle stagioni archiviate.' });
  }
};

// GET /api/leagues/:id/seasons/:season - Classifica finale e rose di una stagione archiviata
export const getLeagueSeasonArchive = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const season = parseInt(req.params.season, 10);

  if (isNaN(season)) {
    return res.status(400).json({ error: 'Stagione non valida' });
  }

  try {
    const denied = await checkLeagueReadAccess(prisma, id, req.userId);
    if (denied) return res.status(denied.status).json({ error: denied.error });

    const archive = await prisma.leagueSeasonArchive.findUnique({
      where: { leagueId_season: { leagueId: id, season } }
    });

    if (!archive) {
      return res.status(404).json({ error: `Stagione ${season} non archiviata per questa lega.` });
    }

    res.json({ archive });
  } catch (error) {
    console.error('Errore recupero stagione archiviata:', error);
    res.status(500).json({ error: 'Errore nel recupero della stagione archiviata.' });
  }
};
