const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const loadTypeScriptModule = (relativePath) => {
  const filename = path.resolve(__dirname, relativePath);
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2016 },
    fileName: filename
  });
  const compiledModule = new Module(filename, module);
  compiledModule.filename = filename;
  compiledModule.paths = Module._nodeModulePaths(path.dirname(filename));
  compiledModule._compile(outputText, filename);
  return compiledModule.exports;
};

const {
  parseRaceTime,
  buildCategoryRaceStats,
  standingsAfterRace,
  fantaRoundSummary
} = loadTypeScriptModule('../src/services/raceStatsService.ts');

const row = (riderId, session, position, extra = {}) => ({
  riderId,
  name: `Pilota ${riderId}`,
  number: null,
  team: null,
  category: 'MOTOGP',
  session,
  position,
  status: 'FINISHED',
  time: null,
  totalLaps: 20,
  points: 0,
  ...extra
});

describe('parseRaceTime', () => {
  it('reads minutes and hours', () => {
    expect(parseRaceTime('40:09.249')).toBeCloseTo(2409.249);
    expect(parseRaceTime('1:02:09.5')).toBeCloseTo(3729.5);
    expect(parseRaceTime(null)).toBeNull();
    expect(parseRaceTime('n/d')).toBeNull();
  });
});

describe('buildCategoryRaceStats', () => {
  const results = [
    row('a', 'QUALIFYING', 3), row('b', 'QUALIFYING', 1), row('c', 'QUALIFYING', 9), row('d', 'QUALIFYING', 2), row('e', 'QUALIFYING', 4),
    row('a', 'RACE', 1, { time: '40:09.249', points: 25 }),
    row('c', 'RACE', 2, { time: '40:11.925', points: 20 }),
    row('b', 'RACE', 3, { time: '40:17.297', points: 16 }),
    row('e', 'RACE', 4, { time: '39:58.000', totalLaps: 19, points: 13 }),
    // ritiro salvato con una posizione (dati vecchi) e ritiro con 100+
    row('d', 'RACE', 5, { status: 'DNF', totalLaps: 11 }),
    row('f', 'RACE', 114, { status: 'DNS', totalLaps: 0, position: null }),
    row('a', 'SPRINT', 2, { points: 9 }), row('c', 'SPRINT', 1, { points: 12 }), row('d', 'SPRINT', 3, { points: 7 })
  ];
  const stats = buildCategoryRaceStats(results);

  it('builds the podium with the gap to the winner and the starting position', () => {
    expect(stats.podium.map(entry => [entry.position, entry.riderId, entry.grid, entry.gapSeconds])).toEqual([
      [1, 'a', 3, null],
      [2, 'c', 9, 2.676],
      [3, 'b', 1, 8.048]
    ]);
  });

  it('counts starters and finishers, a retirement stored with a position included', () => {
    expect(stats.starters).toBe(5);
    expect(stats.finishers).toBe(4);
    expect(stats.retirements.map(entry => [entry.riderId, entry.status, entry.laps, entry.raceLaps])).toEqual([
      ['d', 'DNF', 11, 20],
      ['f', 'DNS', 0, 20]
    ]);
  });

  it('ranks the places gained and lost from the grid', () => {
    expect(stats.gainers.map(entry => [entry.riderId, entry.gained])).toEqual([['c', 7], ['a', 2]]);
    expect(stats.losers.map(entry => [entry.riderId, entry.gained])).toEqual([['b', -2]]);
  });

  it('sums the weekend points of Sprint and race', () => {
    expect(stats.weekend.map(entry => [entry.riderId, entry.sprint, entry.race, entry.points])).toEqual([
      ['a', 2, 1, 34],
      ['c', 1, 2, 32],
      ['b', null, 3, 16],
      ['e', null, 4, 13],
      ['d', 3, null, 7]
    ]);
  });

  it('prefers the official gap when it was saved', () => {
    const official = buildCategoryRaceStats([
      row('a', 'RACE', 1, { time: '40:00.000', gapFirst: 0, lapsBehind: 0 }),
      row('b', 'RACE', 2, { time: '40:05.000', gapFirst: 4.987, lapsBehind: 0 }),
      row('c', 'RACE', 3, { time: '40:00.000', gapFirst: 0, lapsBehind: 1 })
    ]);
    expect(official.podium.map(entry => [entry.gapSeconds, entry.lapsDown])).toEqual([[null, null], [4.987, null], [null, 1]]);
  });

  it('marks a finisher a lap down instead of giving a time gap', () => {
    const lapped = buildCategoryRaceStats([
      row('a', 'RACE', 1, { time: '40:00.000' }),
      row('b', 'RACE', 2, { time: '40:05.000' }),
      row('c', 'RACE', 3, { time: '39:10.000', totalLaps: 19 })
    ]);
    expect(lapped.podium[2]).toMatchObject({ riderId: 'c', gapSeconds: null, lapsDown: 1 });
    expect(lapped.weekend).toEqual([]);
  });
});

describe('standingsAfterRace', () => {
  it('ranks after the GP and keeps the previous position', () => {
    const rows = [
      { riderId: 'a', name: 'A', before: 100, after: 125, winsBefore: 2, winsAfter: 3 },
      { riderId: 'b', name: 'B', before: 110, after: 116, winsBefore: 1, winsAfter: 1 },
      { riderId: 'c', name: 'C', before: 0, after: 20, winsBefore: 0, winsAfter: 0 }
    ];
    expect(standingsAfterRace(rows)).toEqual([
      { position: 1, previousPosition: 2, riderId: 'a', name: 'A', points: 125, gained: 25 },
      { position: 2, previousPosition: 1, riderId: 'b', name: 'B', points: 116, gained: 6 },
      { position: 3, previousPosition: null, riderId: 'c', name: 'C', points: 20, gained: 20 }
    ]);
  });
});

describe('fantaRoundSummary', () => {
  it('aggregates the round across leagues, lowest score being the best', () => {
    const summary = fantaRoundSummary(
      [
        { predicted: 1, actual: 1 },
        { predicted: 3, actual: 1 },
        { predicted: 5, actual: null }
      ],
      4,
      [30, 12, 21]
    );
    expect(summary).toEqual({ lineups: 4, teams: 3, avgScore: 21, bestScore: 12, exact: 1, avgError: 1 });
  });
});
