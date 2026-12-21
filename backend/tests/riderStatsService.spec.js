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
  summarizeSeason,
  buildRounds,
  headToHead,
  predictionStats,
  standingPosition,
  mostFrequent
} = loadTypeScriptModule('../src/services/riderStatsService.ts');

const race = (round) => ({ id: `race-${round}`, name: `GP ${round} `, round, season: 2026, gpDate: new Date(2026, 2, round) });
const result = (round, session, position, extra = {}) => ({
  session,
  position,
  status: position === null ? 'DNF' : 'FINISHED',
  points: 0,
  category: 'MOTOGP',
  team: 'Team A',
  race: race(round),
  ...extra
});

// Tre GP: vittoria partendo dalla pole, terzo partendo sesto, ritiro partendo secondo
const weekend = [
  result(1, 'QUALIFYING', 1), result(1, 'SPRINT', 1, { points: 12 }), result(1, 'RACE', 1, { points: 25, fastestLap: true }),
  result(2, 'QUALIFYING', 6), result(2, 'SPRINT', 4, { points: 7 }), result(2, 'RACE', 3, { points: 16 }),
  result(3, 'QUALIFYING', 2), result(3, 'SPRINT', null), result(3, 'RACE', null)
];

describe('summarizeSeason', () => {
  const stats = summarizeSeason(weekend);

  it('counts race and Sprint results separately', () => {
    expect(stats).toMatchObject({
      races: 3, wins: 1, podiums: 2, top10: 2, dnf: 1,
      sprints: 3, sprintWins: 1, sprintPodiums: 1
    });
  });

  it('sums championship points of races and Sprints', () => {
    expect(stats.points).toBe(60);
  });

  it('averages classified finishes and the positions gained from the grid', () => {
    expect(stats.avgFinish).toBe(2);
    expect(stats.bestFinish).toBe(1);
    // gara 1: 1 → 1 (0), gara 2: 6 → 3 (+3); la gara 3 non conta (ritirato)
    expect(stats.avgPositionsGained).toBe(1.5);
    expect(stats.poles).toBe(1);
    expect(stats.fastestLaps).toBe(1);
    expect(stats.frontRows).toBe(2);
    expect(stats.avgQualifying).toBe(3);
  });

  it('does not count a retirement stored with a position as a finish', () => {
    const old = summarizeSeason([result(1, 'RACE', 27, { status: 'DNF' }), result(2, 'RACE', 5)]);
    expect(old).toMatchObject({ races: 2, dnf: 1, avgFinish: 5, top10: 1 });
    expect(buildRounds([result(1, 'RACE', 27, { status: 'DNF' })])[0]).toMatchObject({ race: null, raceStatus: 'DNF' });
  });

  it('handles a season without classified races', () => {
    const empty = summarizeSeason([result(1, 'RACE', null)]);
    expect(empty.avgFinish).toBeNull();
    expect(empty.bestFinish).toBeNull();
    expect(empty.avgPositionsGained).toBeNull();
  });
});

describe('buildRounds', () => {
  it('builds one row per GP in round order with the weekend points', () => {
    const rows = buildRounds([...weekend].reverse());
    expect(rows.map(row => row.round)).toEqual([1, 2, 3]);
    expect(rows[0]).toMatchObject({ name: 'GP 1', qualifying: 1, sprint: 1, race: 1, points: 37 });
    expect(rows[2]).toMatchObject({ race: null, raceStatus: 'DNF', sprintStatus: 'DNF', points: 0 });
  });
});

describe('headToHead', () => {
  it('compares only the sessions where both riders are classified', () => {
    const rider = buildRounds(weekend);
    const mate = buildRounds([
      result(1, 'QUALIFYING', 3), result(1, 'RACE', 2),
      result(2, 'QUALIFYING', 4), result(2, 'RACE', 1),
      result(3, 'QUALIFYING', 1), result(3, 'RACE', 5)
    ]);
    expect(headToHead(rider, mate)).toEqual({
      racesTogether: 3, raceAhead: 1, raceBehind: 1, qualifyingAhead: 1, qualifyingBehind: 2
    });
  });
});

describe('predictionStats', () => {
  it('measures the prediction error on classified finishes only', () => {
    expect(predictionStats([
      { predicted: 3, actual: 3 },
      { predicted: 5, actual: 2 },
      { predicted: 1, actual: 2 },
      { predicted: 4, actual: null }
    ])).toEqual({ picks: 4, exact: 1, withinTwo: 2, avgError: 1.3 });
  });
});

describe('standingPosition', () => {
  it('ranks by points, then wins', () => {
    const rows = [
      { riderId: 'a', points: 100, wins: 1 },
      { riderId: 'b', points: 120, wins: 0 },
      { riderId: 'c', points: 100, wins: 3 }
    ];
    expect(standingPosition(rows, 'a')).toEqual({ position: 3, of: 3 });
    expect(standingPosition(rows, 'c')).toEqual({ position: 2, of: 3 });
    expect(standingPosition(rows, 'z')).toBeNull();
  });
});

describe('mostFrequent', () => {
  it('returns the most frequent value, the latest on a tie', () => {
    expect(mostFrequent(['A', 'B', 'B'])).toBe('B');
    expect(mostFrequent(['A', 'B'])).toBe('B');
    expect(mostFrequent([])).toBeNull();
  });
});
