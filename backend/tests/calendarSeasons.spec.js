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

const { calendarSeasonsToSync, isSeasonNotFoundError } = loadTypeScriptModule('../src/services/calendarSeasons.ts');

describe('calendarSeasonsToSync', () => {
  const december2026 = new Date('2026-12-21T10:00:00Z');

  it('syncs the current and the next season when no year is requested', () => {
    expect(calendarSeasonsToSync(undefined, december2026)).toEqual([2026, 2027]);
    expect(calendarSeasonsToSync('', december2026)).toEqual([2026, 2027]);
  });

  it('syncs only the requested season', () => {
    expect(calendarSeasonsToSync(2027, december2026)).toEqual([2027]);
    expect(calendarSeasonsToSync('2025', december2026)).toEqual([2025]);
  });
});

describe('isSeasonNotFoundError', () => {
  it('recognises the API answer for an unpublished season', () => {
    const error = { response: { status: 404, data: { error_type: 'season_not_found' } } };
    expect(isSeasonNotFoundError(error)).toBe(true);
  });

  it('does not hide other failures', () => {
    expect(isSeasonNotFoundError({ response: { status: 500, data: {} } })).toBe(false);
    expect(isSeasonNotFoundError(new Error('timeout'))).toBe(false);
  });
});
