const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { SessionType } = require('@prisma/client');
const { createLoader } = require('./helpers/loadTypeScript');

// La matrice di GitHub Actions chiama queste rotte: se una cambia, i risultati smettono di arrivare in silenzio
const workflow = fs.readFileSync(path.resolve(__dirname, '../../.github/workflows/cron-jobs.yml'), 'utf8');
const RACE = '44444444-4444-4444-8444-444444444444';
const SECRET = 'chiave-di-prova';

const matrixValues = name => workflow.match(new RegExp(`^ +${name}: \\[(.+)\\]$`, 'm'))[1].split(',').map(value => value.trim());
const fillIn = (url, category = 'MOTOGP', session = 'RACE') => url
  .replace('$RACE_ID', RACE)
  .replace('${{ matrix.category }}', category)
  .replace('${{ matrix.session }}', session);

// Ogni curl ha l'indirizzo scritto sulla riga oppure nella variabile API_URL appena sopra
const calls = [];
let apiUrl;
for (const line of workflow.split('\n')) {
  apiUrl = line.match(/API_URL="https:\/\/[^/]+([^"]+)"/)?.[1] ?? apiUrl;
  if (!line.includes('curl ')) continue;
  calls.push({
    method: line.match(/-X (\w+)/)?.[1] ?? 'GET',
    url: line.match(/https:\/\/[^/]+([^"\s]+)/)?.[1] ?? apiUrl,
    needsSecret: line.includes('Bearer $CRON_SECRET')
  });
}

const race = { id: RACE, name: 'GP di prova', season: 2027, startDate: new Date(), endDate: new Date(), gpDate: new Date() };
const load = createLoader({
  race: { findUnique: async () => race, findFirst: async () => race, findMany: async () => [race] },
  raceResult: { deleteMany: async () => ({ count: 0 }) },
  syncLog: { create: async () => ({ id: 'log' }) }
});
const { motogpApi } = load('services/motogpApiService.ts');
const app = express();
app.use('/api/sync', load('routes/sync.ts').default);
app.use('/api/races', load('routes/races.ts').default);

const originalSecret = process.env.CRON_SECRET;
let server;
beforeAll(done => {
  process.env.CRON_SECRET = SECRET;
  jest.spyOn(console, 'log').mockImplementation(() => {});
  // Nessuna chiamata vera all'API della MotoGP
  for (const method of Object.getOwnPropertyNames(Object.getPrototypeOf(motogpApi))) {
    if (method !== 'constructor') jest.spyOn(motogpApi, method).mockResolvedValue(true);
  }
  server = app.listen(0, '127.0.0.1', done);
});
afterAll(done => {
  if (originalSecret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = originalSecret;
  jest.restoreAllMocks();
  server.close(done);
});
const statusOf = async (method, url, secret) => {
  const headers = secret ? { Authorization: `Bearer ${secret}` } : {};
  return (await fetch(`http://127.0.0.1:${server.address().port}${url}`, { method, headers })).status;
};

describe('GitHub Actions sync workflow', () => {
  it('finds every call the workflow makes', () => {
    expect(calls).toHaveLength(6);
  });

  it.each(calls.map(({ method, url, needsSecret }) => [method, fillIn(url), needsSecret]))('%s %s answers', async (method, url, needsSecret) => {
    expect(await statusOf(method, url, needsSecret && SECRET)).toBe(200);
    if (!needsSecret) return;
    // Queste rotte cambiano i dati: senza la chiave giusta non partono
    expect(await statusOf(method, url)).toBe(401);
    expect(await statusOf(method, url, 'sbagliata')).toBe(401);
  });

  it('syncs only the category and session of each matrix job', async () => {
    const { method, url } = calls.find(({ url }) => url.includes('matrix.session'));

    for (const category of matrixValues('category')) {
      for (const session of matrixValues('session')) {
        motogpApi.syncSession.mockClear();
        expect(await statusOf(method, fillIn(url, category, session), SECRET)).toBe(200);
        expect(motogpApi.syncSession.mock.calls).toEqual([[RACE, category, session]]);
      }
    }
  });

  it('has a job for every session the app knows', () => {
    expect(matrixValues('session').sort()).toEqual(Object.values(SessionType).sort());
  });
});
