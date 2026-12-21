const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

// Compila un modulo TypeScript; gli import relativi vengono presi da `localModules`
const loadTypeScriptModule = (relativePath, localModules = {}) => {
  const filename = path.resolve(__dirname, relativePath);
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      esModuleInterop: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2016
    },
    fileName: filename
  });
  const compiledModule = new Module(filename, module);
  compiledModule.filename = filename;
  compiledModule.paths = Module._nodeModulePaths(path.dirname(filename));
  compiledModule.require = id => localModules[id] ?? require(id);
  compiledModule._compile(outputText, filename);
  return compiledModule.exports;
};

const standingsService = loadTypeScriptModule('../src/services/standingsService.ts');
const { keepSeasonScores } = standingsService;
const { buildSeasonArchiveSnapshot } = loadTypeScriptModule(
  '../src/services/seasonArchiveService.ts',
  { './standingsService': standingsService }
);

const race = (season, day) => ({ season, gpDate: new Date(`${season}-03-${String(day).padStart(2, "0")}T14:00:00Z`) });

const score = (raceId, raceInfo, totalPoints) => ({ raceId, race: raceInfo, totalPoints });

const rider = (riderId, name, number, category, purchasePrice) => ({
  riderId,
  purchasePrice,
  rider: { name, number, category }
});

const r2025 = race(2025, 10);
const r2026a = race(2026, 1);
const r2026b = race(2026, 8);

const teams = [
  {
    id: 'alpha',
    name: 'Alpha',
    userId: 'user-alpha',
    startingPoints: 0,
    user: { username: 'alice' },
    riders: [
      rider('r2', 'Zeta', 2, 'MOTOGP', 120),
      rider('r1', 'Alfa', 1, 'MOTO2', 60),
      rider('r3', 'Beta', 3, 'MOTOGP', 90)
    ],
    scores: [score('race-2025', r2025, -50), score('race-1', r2026a, 30), score('race-2', r2026b, 10)]
  },
  {
    id: 'beta',
    name: 'Beta',
    userId: 'user-beta',
    startingPoints: 5,
    user: { username: 'bob' },
    riders: [],
    scores: [score('race-1', r2026a, 20)]
  }
];

describe('keepSeasonScores', () => {
  it('drops the scores of races from other seasons', () => {
    const filtered = keepSeasonScores(teams, 2026);

    expect(filtered[0].scores.map(s => s.raceId)).toEqual(['race-1', 'race-2']);
    expect(filtered[1].scores.map(s => s.raceId)).toEqual(['race-1']);
    expect(teams[0].scores).toHaveLength(3);
  });
});

describe('buildSeasonArchiveSnapshot', () => {
  const snapshot = buildSeasonArchiveSnapshot(keepSeasonScores(teams, 2026));

  it('freezes the final standings of the season, starting points included', () => {
    expect(snapshot.standings).toEqual([
      { position: 1, teamId: 'beta', teamName: 'Beta', userId: 'user-beta', userName: 'bob', totalPoints: 25, gamesPlayed: 1 },
      { position: 2, teamId: 'alpha', teamName: 'Alpha', userId: 'user-alpha', userName: 'alice', totalPoints: 40, gamesPlayed: 2 }
    ]);
  });

  it('counts the races scored in the season only', () => {
    expect(snapshot.racesScored).toBe(2);
  });

  it('keeps the rosters in standings order, riders grouped by category', () => {
    expect(snapshot.rosters.map(r => r.teamId)).toEqual(['beta', 'alpha']);
    expect(snapshot.rosters[1].riders.map(r => r.name)).toEqual(['Alfa', 'Beta', 'Zeta']);
    expect(snapshot.rosters[1].riders[0]).toEqual({
      riderId: 'r1', name: 'Alfa', number: 1, category: 'MOTO2', purchasePrice: 60
    });
  });
});
