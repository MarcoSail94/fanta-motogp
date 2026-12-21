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

const { parseConditionNumber, resultDetails, buildSessionReport, formatLapTime, lapSeconds } =
  loadTypeScriptModule('../src/services/sessionDetails.ts');

describe('parseConditionNumber', () => {
  it('reads temperatures and humidity as the API writes them', () => {
    expect(parseConditionNumber('16\u00ba')).toBe(16);
    expect(parseConditionNumber('59%')).toBe(59);
    expect(parseConditionNumber(' -2 ')).toBe(-2);
    expect(parseConditionNumber(null)).toBeNull();
    expect(parseConditionNumber('n/d')).toBeNull();
  });
});

describe('resultDetails', () => {
  it('keeps gap, laps behind and average speed of a classified race finisher', () => {
    expect(resultDetails({ position: 2, status: 'INSTND', gap: { first: '2.200', lap: '0' }, average_speed: 158.9 }, 'RACE'))
      .toEqual({ gapFirst: 2.2, lapsBehind: 0, averageSpeed: 158.9, topSpeed: null });
  });

  it('drops the gap of a retired rider, whose "lap" counts the missing laps', () => {
    expect(resultDetails({ position: null, status: 'OUTSTND', gap: { first: '0.000', lap: '22' }, average_speed: 141.2 }, 'SPRINT'))
      .toEqual({ gapFirst: null, lapsBehind: null, averageSpeed: 141.2, topSpeed: null });
  });

  it('keeps only the top speed in qualifying and practice', () => {
    expect(resultDetails({ position: 2, status: 'INSTND', gap: { first: '0.151', prev: '0.151' }, top_speed: 332.1 }, 'QUALIFYING'))
      .toEqual({ gapFirst: null, lapsBehind: null, averageSpeed: null, topSpeed: 332.1 });
  });
});

describe('buildSessionReport', () => {
  const session = { condition: { track: 'Dry', air: '16\u00ba', humidity: '59%', ground: '19\u00ba', weather: 'Partly-Cloudy' } };
  const records = [
    { type: 'fastestLap', rider: { full_name: 'Raul Fernandez', riders_id: 'rf-uuid' }, bestLap: { number: 3, time: '01:29.458' }, speed: '161.1', year: null, isNewRecord: true },
    { type: 'bestLap', rider: { full_name: 'Raul Fernandez', riders_id: 'rf-uuid' }, bestLap: { number: null, time: '01:29.976' }, speed: '160.2', year: 2025 },
    { type: 'recordLap', rider: { full_name: 'Marco Bezzecchi ', riders_id: 'mb-uuid' }, bestLap: { number: null, time: '01:27.844' }, speed: '164.1', year: 2026 }
  ];

  it('reads conditions, the fastest lap and the circuit record', () => {
    expect(buildSessionReport(session, records)).toEqual({
      track: 'Dry',
      weather: 'Partly-Cloudy',
      airTemp: 16,
      groundTemp: 19,
      humidity: 59,
      fastestLapRiderApiId: 'rf-uuid',
      fastestLapTime: '1:29.458',
      fastestLapNumber: 3,
      fastestLapSpeed: 161.1,
      fastestLapIsRecord: true,
      circuitRecordRider: 'Marco Bezzecchi',
      circuitRecordTime: '1:27.844',
      circuitRecordSpeed: 164.1,
      circuitRecordYear: 2026
    });
  });

  it('recognises a new record only when the fastest lap beats the previous race record', () => {
    const slower = [
      { type: 'fastestLap', rider: { riders_id: 'x' }, bestLap: { number: 4, time: '01:34.187' }, isNewRecord: true },
      { type: 'bestLap', rider: { riders_id: 'y' }, bestLap: { number: null, time: '01:31.107' }, year: 2024 }
    ];
    expect(buildSessionReport(session, slower).fastestLapIsRecord).toBe(false);
    // circuito nuovo: nessun record precedente da battere
    expect(buildSessionReport(session, [slower[0]]).fastestLapIsRecord).toBe(false);
  });

  it('copes with a session without records or conditions', () => {
    expect(buildSessionReport({}, undefined)).toMatchObject({ track: null, fastestLapRiderApiId: null, fastestLapIsRecord: false });
  });

  it('converts lap times to seconds', () => {
    expect(lapSeconds('01:29.458')).toBeCloseTo(89.458);
    expect(lapSeconds('2:02.221')).toBeCloseTo(122.221);
    expect(lapSeconds(undefined)).toBeNull();
  });

  it('formats lap times without the leading zero', () => {
    expect(formatLapTime('01:29.458')).toBe('1:29.458');
    expect(formatLapTime('1:29.458')).toBe('1:29.458');
    expect(formatLapTime(null)).toBeNull();
  });
});
