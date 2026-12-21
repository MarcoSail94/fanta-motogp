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

const { ridersToDeactivate, publishedCategoriesOf, MIN_PUBLISHED_RIDERS } =
  loadTypeScriptModule('../src/services/riderRoster.ts');

const rider = (id, category, isActive = true, apiRiderId = `api-${id}`) => ({ id, apiRiderId, category, isActive });

describe('publishedCategoriesOf', () => {
  it('keeps only categories with a full rider list', () => {
    const categories = [
      ...Array(MIN_PUBLISHED_RIDERS).fill('MOTOGP'),
      ...Array(MIN_PUBLISHED_RIDERS - 1).fill('MOTO2')
    ];
    expect([...publishedCategoriesOf(categories)]).toEqual(['MOTOGP']);
  });
});

describe('ridersToDeactivate', () => {
  const stored = [
    rider('stays', 'MOTOGP'),
    rider('retired', 'MOTOGP'),
    rider('moto3', 'MOTO3'),
    rider('already-off', 'MOTOGP', false),
    rider('no-api-id', 'MOTO2', true, null)
  ];
  const apiIds = new Set(['api-stays']);

  it('deactivates riders missing from published categories only', () => {
    const ids = ridersToDeactivate(stored, apiIds, new Set(['MOTOGP', 'MOTO2'])).map(r => r.id);
    expect(ids).toEqual(['retired', 'no-api-id']);
  });

  it('leaves a category alone until its list is published', () => {
    const ids = ridersToDeactivate(stored, apiIds, new Set(['MOTOGP'])).map(r => r.id);
    expect(ids).not.toContain('moto3');
  });
});
