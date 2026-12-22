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

const { missingRiderScores } = loadTypeScriptModule('../src/services/missingRiders.ts');
const { pickBestAndWorst } = loadTypeScriptModule('../src/services/roundRecapService.ts');

const ALL = ['MOTOGP', 'MOTO2', 'MOTO3'];
const LAST = { MOTOGP: 20, MOTO2: 26, MOTO3: 24 };
const total = scores => scores.reduce((sum, score) => sum + score.points, 0);

describe('missingRiderScores', () => {
  it('gives a team without a roster the full penalty instead of 0', () => {
    const scores = missingRiderScores([], ALL, LAST);
    expect(scores).toHaveLength(6);
    expect(scores.every(score => score.points === 30 && score.missing)).toBe(true);
    expect(total(scores)).toBe(180);
  });

  it('scores an empty slot as an unclassified rider predicted 30th', () => {
    expect(missingRiderScores([], ['MOTOGP'], LAST)[0]).toMatchObject({ base: 21, predictionMalus: 9, points: 30, actual: null });
  });

  it('fills only the slots that are empty', () => {
    const scores = missingRiderScores(['MOTOGP', 'MOTOGP', 'MOTO2'], ALL, LAST);
    expect(scores.map(score => score.riderCategory)).toEqual(['MOTO2', 'MOTO3', 'MOTO3']);
  });

  it('ignores the categories whose race was cancelled', () => {
    const scores = missingRiderScores([], ['MOTOGP', 'MOTO3'], LAST);
    expect(scores.map(score => score.riderCategory)).toEqual(['MOTOGP', 'MOTOGP', 'MOTO3', 'MOTO3']);
  });

  it('leaves a full lineup alone even when a rider has since changed category', () => {
    expect(missingRiderScores(['MOTOGP', 'MOTOGP', 'MOTOGP', 'MOTO2', 'MOTO3', 'MOTO3'], ALL, LAST)).toEqual([]);
  });
});

describe('pickBestAndWorst', () => {
  it('never picks an empty slot', () => {
    const picks = pickBestAndWorst([
      { rider: 'A', riderCategory: 'MOTOGP', points: 4, predicted: 2 },
      { rider: 'B', riderCategory: 'MOTO2', points: 12, predicted: 5 },
      ...missingRiderScores([], ['MOTO3'], LAST)
    ]);
    expect([picks.bestPick.rider, picks.worstPick.rider]).toEqual(['A', 'B']);
    expect(pickBestAndWorst(missingRiderScores([], ALL, LAST))).toEqual({ bestPick: null, worstPick: null });
  });
});
