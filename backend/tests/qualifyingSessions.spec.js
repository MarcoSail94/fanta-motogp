const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const loadTypeScriptModule = (relativePath) => {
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
  compiledModule._compile(outputText, filename);
  return compiledModule.exports;
};

const { pickQualifyingSessions, pickSprintQualifyingSession } = loadTypeScriptModule('../src/services/qualifyingSessions.ts');

const session = (id, type, number, date) => ({ id, type, number, date });

describe('pickQualifyingSessions', () => {
  it('picks Q1 and Q2 in the 2026 format', () => {
    const sessions = [
      session('fp1', 'FP', 1, '2026-11-27T10:45:00+01:00'),
      session('q1', 'Q', 1, '2026-11-28T10:50:00+01:00'),
      session('q2', 'Q', 2, '2026-11-28T11:15:00+01:00'),
      session('spr', 'SPR', null, '2026-11-28T15:25:00+01:00')
    ];

    const { q1, q2 } = pickQualifyingSessions(sessions);
    expect([q1.id, q2.id]).toEqual(['q1', 'q2']);
  });

  it('ignores a Sprint Qualifying with its own type', () => {
    const sessions = [
      session('spq', 'SPQ', null, '2027-03-05T16:00:00+07:00'),
      session('q1', 'Q', 1, '2027-03-06T12:00:00+07:00'),
      session('q2', 'Q', 2, '2027-03-06T12:25:00+07:00')
    ];

    const { q1, q2 } = pickQualifyingSessions(sessions);
    expect([q1.id, q2.id]).toEqual(['q1', 'q2']);
  });

  it('takes the Saturday Q1 when the Sprint Qualifying is also numbered 1', () => {
    const sessions = [
      session('spq', 'Q', 1, '2027-03-05T16:00:00+07:00'),
      session('q1', 'Q', 1, '2027-03-06T12:00:00+07:00'),
      session('q2', 'Q', 2, '2027-03-06T12:25:00+07:00')
    ];

    expect(pickQualifyingSessions(sessions).q1.id).toBe('q1');
  });

  it('returns nothing when qualifying is missing', () => {
    const { q1, q2 } = pickQualifyingSessions([session('fp1', 'FP', 1, '2027-03-05T12:00:00+07:00')]);
    expect(q1).toBeUndefined();
    expect(q2).toBeUndefined();
  });
});

describe('pickSprintQualifyingSession', () => {
  const q1 = session('q1', 'Q', 1, '2027-03-06T12:00:00+07:00');
  const q2 = session('q2', 'Q', 2, '2027-03-06T12:25:00+07:00');

  it('picks a Sprint Qualifying with its own type', () => {
    const spq = session('spq', 'SPQ', null, '2027-03-05T16:00:00+07:00');
    expect(pickSprintQualifyingSession([q1, q2, spq]).id).toBe('spq');
  });

  it('picks the Friday session when the Sprint Qualifying is numbered like Q1', () => {
    const spq = session('spq', 'Q', 1, '2027-03-05T16:00:00+07:00');
    expect(pickSprintQualifyingSession([q1, spq, q2]).id).toBe('spq');
  });

  it('finds nothing in the 2026 format', () => {
    expect(pickSprintQualifyingSession([q1, q2])).toBeUndefined();
  });
});
