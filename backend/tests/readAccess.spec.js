const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const express = require('express');
const jwt = require('jsonwebtoken');
const ts = require('typescript');
const prismaPackage = require('@prisma/client');

const PRIVATE = '11111111-1111-4111-8111-111111111111';
const PUBLIC = '22222222-2222-4222-8222-222222222222';
const TEAM = '33333333-3333-4333-8333-333333333333';
const RACE = '44444444-4444-4444-8444-444444444444';
const RIDER = '55555555-5555-4555-8555-555555555555';
const inHours = hours => new Date(Date.now() + hours * 60 * 60 * 1000);

const leagues = {
  [PRIVATE]: { id: PRIVATE, isPrivate: true, currentSeason: 2027, lineupVisibility: 'ALWAYS_VISIBLE', members: [], teams: [] },
  [PUBLIC]: { id: PUBLIC, isPrivate: false, currentSeason: 2027, lineupVisibility: 'ALWAYS_VISIBLE', members: [], teams: [] }
};
const races = [
  { id: RACE, startDate: inHours(-48), sprintDate: inHours(-1), cancellations: [] },
  // Weekend iniziato, ma la Sprint è ancora da correre
  { id: 'sprint-tra-poco', startDate: inHours(-24), sprintDate: inHours(1) },
  { id: 'orari-non-pubblicati', startDate: inHours(72), sprintDate: null }
];
// Formazioni salvate: il pilota è schierato in tutte tranne una
const lineups = [
  { raceId: RACE, riders: [RIDER] },
  { raceId: RACE, riders: [] },
  { raceId: 'sprint-tra-poco', riders: [RIDER] },
  { raceId: 'orari-non-pubblicati', riders: [RIDER] }
];
const lineupsWhere = ({ raceId }) => lineups.filter(lineup => !raceId || raceId.in.includes(lineup.raceId));

// Quello che è stato letto dal database: chi resta fuori non deve far leggere altro
let reads = [];
const list = name => async () => {
  reads.push(name);
  return [];
};
const findLeague = async ({ where }) => leagues[where.id] ?? null;
// La squadra è di anna, nella lega privata
const findTeam = async ({ where }) => {
  if (where.id !== TEAM || (where.userId && where.userId !== 'anna')) return null;
  return { id: TEAM, leagueId: PRIVATE, riders: [{ riderId: RIDER }] };
};

const fakePrisma = {
  $queryRaw: async () => [],
  league: { findUnique: findLeague, findUniqueOrThrow: findLeague },
  leagueMember: { findUnique: async ({ where }) => (where.userId_leagueId.userId === 'anna' ? { userId: 'anna' } : null) },
  leagueSeasonArchive: {
    findMany: list('leagueSeasonArchive'),
    findUnique: async () => {
      reads.push('leagueSeasonArchive');
      return { season: 2025, standings: [], rosters: [] };
    }
  },
  lineupRider: {
    findMany: async ({ where }) => lineupsWhere(where.lineup)
      .filter(({ riders }) => riders.includes(where.riderId))
      .map(({ raceId }) => ({ predictedPosition: 1, lineup: { raceId } }))
  },
  race: { findUnique: async () => races[0], findMany: async () => races },
  raceLineup: { findFirst: async () => null, count: async ({ where }) => lineupsWhere(where).length },
  raceResult: {
    findMany: async ({ where }) => {
      reads.push('raceResult');
      if (where.riderId === RIDER) {
        return [{
          session: 'RACE', position: 1, status: 'FINISHED', points: 25, category: 'MOTOGP', team: null, fastestLap: false,
          race: { id: RACE, name: 'GRAND PRIX OF THAILAND', round: 1, season: 2027, gpDate: inHours(24) }
        }];
      }
      return (where.riderId?.in ?? []).map(riderId => ({ riderId, session: 'FP1', position: 1 }));
    }
  },
  rider: { findUnique: async () => ({ id: RIDER, name: 'Pilota' }) },
  team: { findUnique: findTeam, findFirst: findTeam, findMany: list('team') }
};

// Carica le route vere con i loro controller e servizi: è finto solo il database
const loaded = new Map();
const loadTypeScriptModule = filename => {
  if (loaded.has(filename)) return loaded.get(filename);
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2016 },
    fileName: filename
  });
  const compiledModule = new Module(filename, module);
  compiledModule.filename = filename;
  compiledModule.paths = Module._nodeModulePaths(path.dirname(filename));
  compiledModule.require = id => {
    if (id === '@prisma/client') return { ...prismaPackage, PrismaClient: function PrismaClient() { return fakePrisma; } };
    return id.startsWith('.') ? loadTypeScriptModule(path.resolve(path.dirname(filename), `${id}.ts`)) : require(id);
  };
  compiledModule._compile(outputText, filename);
  loaded.set(filename, compiledModule.exports);
  return compiledModule.exports;
};
const routers = Object.fromEntries(['leagues', 'teams', 'lineups', 'riders'].map(name =>
  [name, loadTypeScriptModule(path.resolve(__dirname, `../src/routes/${name}.ts`)).default]
));

let server;
const get = async (url, userId) => {
  const headers = userId
    ? { Authorization: `Bearer ${jwt.sign({ userId }, process.env.JWT_SECRET || 'secret')}` }
    : {};
  const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`, { headers });
  return { status: response.status, body: await response.json() };
};

beforeAll(async () => {
  const app = express();
  Object.entries(routers).forEach(([name, router]) => app.use(`/${name}`, router));
  server = await new Promise(resolve => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
});
afterAll(() => new Promise(resolve => server.close(resolve)));
beforeEach(() => { reads = []; });

describe('private leagues', () => {
  // Tutte le letture di una lega, prese dalle route: una nuova finisce nei test da sola
  const leagueReads = routers.leagues.stack
    .filter(({ route }) => route?.methods.get && route.path.includes(':id'))
    .map(({ route }) => route.path);
  const urlOf = (route, leagueId) => `/leagues${route}`
    .replace(':id', leagueId).replace(':raceId', RACE).replace(':season', '2025');

  it('finds the league reads to check', () => {
    expect(leagueReads).toEqual(expect.arrayContaining([
      '/:id', '/:id/standings', '/:id/seasons', '/:id/seasons/:season',
      '/:id/race/:raceId/lineups', '/web/:id/race/:raceId/lineups'
    ]));
  });

  it.each(leagueReads)('keeps outsiders out of GET %s', async route => {
    const url = urlOf(route, PRIVATE);

    expect((await get(url)).status).toBe(401);
    expect(await get(url, 'bruno')).toEqual({ status: 403, body: { error: 'Non sei membro di questa lega' } });
    expect(reads).toEqual([]);

    expect((await get(url, 'anna')).status).toBe(200);
  });

  it.each(leagueReads)('leaves public leagues open on GET %s', async route => {
    expect((await get(urlOf(route, PUBLIC), 'bruno')).status).toBe(200);
  });

  it('answers 404 for a league that does not exist', async () => {
    const missing = '99999999-9999-4999-8999-999999999999';
    expect((await get(`/leagues/${missing}/standings`, 'anna')).status).toBe(404);
  });

  it('shows the standings of a team only to the members of its league', async () => {
    expect((await get(`/teams/${TEAM}/standings`, 'bruno')).status).toBe(403);
    expect(reads).toEqual([]);
    expect((await get(`/teams/${TEAM}/standings`, 'anna')).status).toBe(200);
  });

  it('does not reveal the riders of somebody else through the practice results', async () => {
    const url = `/lineups/${RACE}?teamId=${TEAM}`;
    expect((await get(url, 'anna')).body.practiceResults).toEqual({ [RIDER]: { FP1: 1 } });
    expect((await get(url, 'bruno')).body.practiceResults).toEqual({});
  });
});

describe('lineups before the deadline', () => {
  it('counts a rider in the public stats only for the races already closed', async () => {
    const { status, body } = await get(`/riders/${RIDER}/stats`);

    expect(status).toBe(200);
    expect(body.season).toBe(2027);
    expect(body.fanta).toMatchObject({ picks: 1, totalLineups: 2 });
  });
});
