const { createLoader } = require('./helpers/loadTypeScript');

const { buildLeagueStats, buildUserStats, loadLeagueStats } = createLoader({})('services/fantaStatsService.ts');

const SLOTS = ['MOTOGP', 'MOTOGP', 'MOTO2', 'MOTO2', 'MOTO3', 'MOTO3'];

// Un punteggio di giornata: i punti dei sei piloti, due per categoria. Ogni squadra ha i suoi piloti
const score = (owner, round, points, { season = 2026, change = () => ({}) } = {}) => {
  const riderScores = points.map((value, slot) => ({
    rider: `${owner}${slot + 1}`, riderCategory: SLOTS[slot], points: value, ...change(slot)
  }));
  return {
    raceId: `${season}-${round}`,
    race: { name: ` GP ${round} `, round, season, gpDate: new Date(Date.UTC(season, round, 1)) },
    totalPoints: riderScores.reduce((sum, rider) => sum + rider.points, 0),
    riderScores
  };
};

// Di norma ogni giornata ha una formazione; withoutLineup sono i GP in cui la squadra non l'ha messa
const team = (id, scores, { withoutLineup = [], ...extra } = {}) => ({
  id, name: `Team ${id}`, userId: `user-${id}`, startingPoints: 0, user: { username: `manager-${id}` },
  lineups: scores.filter(({ raceId }) => !withoutLineup.includes(raceId)).map(({ raceId }) => ({ raceId })),
  scores, ...extra
});
const league = (id, teams, extra = {}) => ({ id, name: `Lega ${id}`, currentSeason: 2026, seasonArchives: [], teams, ...extra });

const all = value => Array(6).fill(value);

describe('league statistics', () => {
  it('gives the round to the lowest score, most recent round first', () => {
    const { roundsPlayed, winners, teams } = buildLeagueStats([
      team('a', [score('a', 1, all(5)), score('a', 2, all(9))]),
      team('b', [score('b', 1, all(7)), score('b', 2, all(8))]),
      team('c', [score('c', 1, all(6)), score('c', 2, all(8.5))])
    ]);

    expect(roundsPlayed).toBe(2);
    expect(winners).toEqual([
      { raceId: '2026-2', name: 'GP 2', round: 2, points: 48, teams: [{ teamId: 'b', teamName: 'Team b' }], margin: 3 },
      { raceId: '2026-1', name: 'GP 1', round: 1, points: 30, teams: [{ teamId: 'a', teamName: 'Team a' }], margin: 6 }
    ]);
    // A parità di vittorie viene prima la media più bassa
    expect(teams.map(({ teamId, wins, average }) => [teamId, wins, average])).toEqual([['a', 1, 42], ['b', 1, 45], ['c', 0, 43.5]]);
  });

  it('shares a tied round and leaves out the margin', () => {
    const { winners, teams } = buildLeagueStats([
      team('a', [score('a', 1, all(5))]), team('b', [score('b', 1, all(5))]), team('c', [score('c', 1, all(6))])
    ]);

    expect(winners[0]).toMatchObject({ margin: null, teams: [{ teamId: 'a' }, { teamId: 'b' }] });
    expect(teams.map(({ wins }) => wins)).toEqual([1, 1, 0]);
  });

  it('has no winner without an opponent', () => {
    const { winners, teams } = buildLeagueStats([team('a', [score('a', 1, all(5))]), team('b', [])]);

    expect(winners).toEqual([]);
    expect(teams).toHaveLength(1);
    expect(teams[0]).toMatchObject({ teamId: 'a', wins: 0, rounds: 1 });
  });

  it('splits the average by category', () => {
    const { teams } = buildLeagueStats([team('a', [score('a', 1, [1, 2, 10, 11, 20, 21]), score('a', 2, [3, 4, 12, 13, 22, 23])])]);

    expect(teams[0]).toMatchObject({ average: 71, best: 65, worst: 77, byCategory: { MOTOGP: 5, MOTO2: 23, MOTO3: 43 } });
  });

  it('ignores a cancelled category, and does not take that round as a record', () => {
    const cancelled = { change: slot => (slot > 3 ? { points: 0, excluded: true } : {}) };
    const { teams, riders } = buildLeagueStats([team('a', [score('a', 1, all(10)), score('a', 2, all(10), cancelled)])]);

    expect(teams[0]).toMatchObject({ average: 50, best: 60, worst: 60, byCategory: { MOTOGP: 20, MOTO2: 20, MOTO3: 20 } });
    expect(riders.byCategory[2].riders[0]).toMatchObject({ average: 10, rounds: 1 });
  });

  it('ranks the riders of each category by average', () => {
    const { riders } = buildLeagueStats([
      team('a', [score('a', 1, [4, 9, 1, 2, 3, 4])]), team('b', [score('b', 1, [-6, 8, 1, 2, 3, 4])])
    ]);

    expect(riders.byCategory.map(({ category }) => category)).toEqual(['MOTOGP', 'MOTO2', 'MOTO3']);
    expect(riders.byCategory[0].riders).toEqual([
      { name: 'b1', teamName: 'Team b', rounds: 1, average: -6 },
      { name: 'a1', teamName: 'Team a', rounds: 1, average: 4 },
      { name: 'b2', teamName: 'Team b', rounds: 1, average: 8 }
    ]);
  });

  it('ranks only the riders lined up often enough', () => {
    const rounds = Array.from({ length: 12 }, (_, index) => index + 1);
    // Il primo pilota vince una volta sola, poi lascia il posto a un altro
    const change = round => slot => (slot === 0 && round > 1 ? { rider: 'titolare' } : {});
    const { riders } = buildLeagueStats([
      team('a', rounds.map(round => score('a', round, [round === 1 ? -20 : 7, 9, 1, 2, 3, 4], { change: change(round) })))
    ]);

    expect(riders.minRounds).toBe(4);
    expect(riders.byCategory[0].riders.map(({ name, rounds: times }) => [name, times])).toEqual([['titolare', 11], ['a2', 12]]);
  });

  it('never asks for more than five rounds', () => {
    const rounds = Array.from({ length: 21 }, (_, index) => score('a', index + 1, all(5)));

    expect(buildLeagueStats([team('a', rounds)]).riders.minRounds).toBe(5);
  });

  it('counts a rider who changes team once, with the last team', () => {
    const traded = { change: slot => (slot === 0 ? { rider: 'ceduto' } : {}) };
    const { riders } = buildLeagueStats([
      team('b', [score('b', 1, all(9)), score('b', 2, [2, 9, 9, 9, 9, 9], traded)]),
      team('a', [score('a', 1, [0, 9, 9, 9, 9, 9], traded), score('a', 2, all(9))])
    ]);

    expect(riders.byCategory[0].riders[0]).toEqual({ name: 'ceduto', teamName: 'Team b', rounds: 2, average: 1 });
  });

  it('does not judge the riders on a penalty or on an empty slot', () => {
    const emptySlot = { change: slot => (slot === 5 ? { rider: 'Slot vuoto', missing: true } : {}) };
    const { riders } = buildLeagueStats([
      team('a', [score('a', 1, all(30))], { withoutLineup: ['2026-1'] }), team('b', [score('b', 1, all(5), emptySlot)])
    ]);

    expect(riders.byCategory.map(entry => entry.riders.map(({ name }) => name))).toEqual([['b1', 'b2'], ['b3', 'b4'], ['b5']]);
  });

  it('copes with old scores without details', () => {
    const old = { ...score('a', 1, all(5)), riderScores: null };

    expect(buildLeagueStats([team('a', [old])]).teams[0]).toMatchObject({
      average: 30, best: null, worst: null, byCategory: { MOTOGP: null, MOTO2: null, MOTO3: null }
    });
  });
});

describe('user statistics', () => {
  const four = (round, mine, season = 2026) => [
    team('me', [score('me', round, all(mine), { season })]),
    ...[5, 6, 7].map(points => team(`rival-${points}`, [score('r', round, all(points), { season })]))
  ];

  it('counts wins and podiums, but no podium when everybody would be on it', () => {
    const small = league('piccola', [9, 8, 7].map(points => team(points === 9 ? 'me' : `x${points}`, [score('x', 1, all(points))])));

    expect(buildUserStats('user-me', [league('uno', four(1, 4)), small])).toMatchObject({ rounds: 2, wins: 1, podiums: 1 });
    expect(buildUserStats('user-me', [league('uno', four(1, 6.5))])).toMatchObject({ wins: 0, podiums: 1 });
    expect(buildUserStats('user-me', [league('uno', four(1, 8))])).toMatchObject({ wins: 0, podiums: 0 });
  });

  it('counts a race played in two leagues as one GP', () => {
    expect(buildUserStats('user-me', [league('uno', four(1, 4)), league('due', four(1, 4))])).toMatchObject({ rounds: 2, races: 1 });
  });

  it('lists every season with the position of the league page', () => {
    const scores = (name, now, before) => [score(name, 1, all(now)), score(name, 1, all(before), { season: 2025 })];
    const teams = [
      // I punti di partenza sono della stagione in corso: nel 2025 non c'entrano
      team('me', scores('me', 5, 4), { startingPoints: 100 }),
      team('x', scores('x', 6, 5)),
      team('nuova', [score('nuova', 1, all(9))])
    ];
    const { seasons, titles } = buildUserStats('user-me', [league('uno', teams)]);

    expect(seasons).toEqual([
      { leagueId: 'uno', leagueName: 'Lega uno', season: 2026, position: 3, teamsCount: 3, points: 130, rounds: 1, wins: 1, average: 30, isFinal: false },
      { leagueId: 'uno', leagueName: 'Lega uno', season: 2025, position: 1, teamsCount: 2, points: 24, rounds: 1, wins: 1, average: 24, isFinal: false }
    ]);
    expect(titles).toBe(0);
  });

  it('takes the final standings of an archived season, and its title', () => {
    const standings = [{ teamId: 'me', position: 1, totalPoints: 51 }, { teamId: 'x', position: 2, totalPoints: 60 }];
    const { seasons, titles, bestSeason } = buildUserStats('user-me', [
      league('uno', four(1, 8, 2025), { seasonArchives: [{ season: 2025, standings }] })
    ]);

    expect(seasons[0]).toMatchObject({ season: 2025, position: 1, teamsCount: 2, points: 51, isFinal: true });
    expect(titles).toBe(1);
    expect(bestSeason).toMatchObject({ season: 2025, position: 1 });
  });

  it('waits for the archive before counting the next season', () => {
    const teams = [team('me', [score('me', 1, all(5)), score('me', 1, all(5), { season: 2027 })])];

    expect(buildUserStats('user-me', [league('uno', teams)]).seasons.map(({ season }) => season)).toEqual([2026]);
  });

  it('prefers the best position, then the one among more teams', () => {
    const duel = league('duello', [team('me', [score('me', 1, all(4))]), team('x', [score('x', 1, all(8))])]);

    expect(buildUserStats('user-me', [league('grande', four(1, 5.5)), duel]).bestSeason).toMatchObject({ leagueName: 'Lega duello', position: 1 });
    expect(buildUserStats('user-me', [duel, league('grande', four(1, 4))]).bestSeason).toMatchObject({ leagueName: 'Lega grande', teamsCount: 4 });
  });

  it('does not celebrate a first place without opponents', () => {
    const alone = league('sola', [team('me', [score('me', 1, all(4))])], {
      currentSeason: 2027, seasonArchives: [{ season: 2026, standings: [{ teamId: 'me', position: 1, totalPoints: 24 }] }]
    });

    expect(buildUserStats('user-me', [alone])).toMatchObject({ titles: 0, bestSeason: null, seasons: [{ position: 1, teamsCount: 1 }] });
  });

  it('finds the best and the worst round, with their league', () => {
    const { bestRound, worstRound } = buildUserStats('user-me', [league('uno', four(1, 4)), league('due', four(2, 9))]);

    expect(bestRound).toEqual({ raceId: '2026-1', name: 'GP 1', season: 2026, leagueName: 'Lega uno', points: 24, position: 1, teamsCount: 4 });
    expect(worstRound).toMatchObject({ name: 'GP 2', leagueName: 'Lega due', points: 54, position: 4 });
    expect(buildUserStats('user-me', [league('uno', four(1, 4))]).worstRound).toBeNull();
  });

  it('compares each category only when both sides had a lineup', () => {
    const mine = [score('me', 1, [1, 1, 10, 10, 6, 6]), score('me', 2, all(5)), score('me', 3, all(30))];
    const teams = [
      team('me', mine, { withoutLineup: ['2026-3'] }),
      team('x', [score('x', 1, [3, 3, 8, 8, 5, 5]), score('x', 2, all(30)), score('x', 3, all(5))], { withoutLineup: ['2026-2'] }),
      team('y', [score('y', 1, [5, 5, 8, 8, 7, 7])])
    ];

    expect(buildUserStats('user-me', [league('uno', teams)]).categories).toEqual([
      { category: 'MOTOGP', advantage: 6 }, { category: 'MOTO2', advantage: -4 }, { category: 'MOTO3', advantage: 0 }
    ]);
  });

  it('has nothing to show before the first round', () => {
    const empty = {
      rounds: 0, races: 0, wins: 0, podiums: 0, titles: 0, average: null,
      bestSeason: null, bestRound: null, worstRound: null, seasons: []
    };

    expect(buildUserStats('user-me', [])).toMatchObject(empty);
    expect(buildUserStats('user-me', [league('uno', [team('me', [])])])).toMatchObject(empty);
  });
});

describe('season of the league statistics', () => {
  const load = (requestedSeason, scoredSeasons = [2027, 2026, 2025]) => loadLeagueStats({
    league: { findUniqueOrThrow: async () => ({ currentSeason: 2026 }) },
    race: { findMany: async () => scoredSeasons.map(season => ({ season })) },
    team: { findMany: async ({ select }) => [team('a', [score('a', 1, all(5), { season: select.scores.where.race.season })])] },
    rider: { findMany: async () => [{ id: 'id-a1', name: 'a1' }] }
  }, 'uno', requestedSeason);

  it('opens the requested one, or the last one played', async () => {
    expect(await load(2025)).toMatchObject({ season: 2025, seasons: [2026, 2025], currentSeason: 2026 });
    expect(await load(NaN)).toMatchObject({ season: 2026 });
    // Il 2027 si apre quando la lega archivia il 2026
    expect(await load(2027)).toMatchObject({ season: 2026 });
  });

  it('is empty before the first score', async () => {
    expect(await load(NaN, [])).toEqual({ season: null, seasons: [], currentSeason: 2026, stats: null });
  });

  it('adds the id of the riders to open their page', async () => {
    const { stats } = await load(2026);

    expect(stats.riders.byCategory[0].riders.map(({ name, riderId }) => [name, riderId])).toEqual([['a1', 'id-a1'], ['a2', null]]);
  });
});
