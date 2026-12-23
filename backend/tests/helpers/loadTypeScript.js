const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const prismaPackage = require('@prisma/client');

// Carica i file TypeScript veri con tutto ciò che importano: è finto solo il database
const createLoader = fakePrisma => {
  const loaded = new Map();

  const load = filename => {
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
      if (!id.startsWith('.')) return require(id);
      const target = path.resolve(path.dirname(filename), id);
      return load([`${target}.ts`, path.join(target, 'index.ts')].find(file => fs.existsSync(file)));
    };
    // Jest dà ai test una copia di process e console: i file caricati devono vedere la stessa
    compiledModule.sandbox = { process, console };
    compiledModule._compile(`"use strict"; const { process, console } = module.sandbox; ${outputText}`, filename);
    loaded.set(filename, compiledModule.exports);
    return compiledModule.exports;
  };

  return relativePath => load(path.resolve(__dirname, '../../src', relativePath));
};

module.exports = { createLoader };
