const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const { Prisma } = require('@prisma/client');

const loadTypeScriptModule = (relativePath, localModules = {}) => {
  const filename = path.resolve(__dirname, relativePath);
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2016 },
    fileName: filename
  });
  const compiledModule = new Module(filename, module);
  compiledModule.filename = filename;
  compiledModule.paths = Module._nodeModulePaths(path.dirname(filename));
  compiledModule.require = id => localModules[id] ?? require(id);
  compiledModule._compile(outputText, filename);
  return compiledModule.exports;
};

const { sendLineupReminders } = loadTypeScriptModule('../src/services/reminderDelivery.ts', {
  './lineupReminders': loadTypeScriptModule('../src/services/lineupReminders.ts'),
  './raceCancellationService': loadTypeScriptModule('../src/services/raceCancellationService.ts'),
  './raceWeekendWindow': loadTypeScriptModule('../src/services/raceWeekendWindow.ts')
});

// Sprint alle 15:00 italiane di sabato 8 maggio
const RACE = {
  id: 'r1', name: 'GRAND PRIX OF SPAIN', season: 2027, cancellations: [],
  startDate: new Date('2027-05-07T00:00:00Z'), sprintDate: new Date('2027-05-08T13:00:00Z')
};
const FRIDAY = new Date('2027-05-07T10:30:00Z');
const SATURDAY = new Date('2027-05-08T09:30:00Z');

const team = (userId, extra = {}) => ({
  id: `team-${userId}`, name: `Team ${userId}`, league: { name: 'Lega', teamsLocked: false },
  user: { id: userId, username: userId, email: `${userId}@example.com` },
  _count: { riders: 9 }, lineups: [], ...extra
});

// Database in memoria con la stessa chiave unica della tabella vera
const fakePrisma = (teams, races = [RACE]) => {
  const sent = new Map();
  const keyOf = ({ userId, raceId, slot }) => `${userId}|${raceId}|${slot}`;
  return {
    sent,
    race: { findMany: async () => races },
    team: { findMany: async () => teams },
    lineupReminder: {
      create: async ({ data }) => {
        if (sent.has(keyOf(data))) {
          throw new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'test' });
        }
        sent.set(keyOf(data), null);
      },
      update: async ({ where, data }) => sent.set(keyOf(where.userId_raceId_slot), data.channel),
      delete: async ({ where }) => sent.delete(keyOf(where.userId_raceId_slot))
    }
  };
};

const channels = ({ pushTo = [], emailWorks = true } = {}) => ({
  push: jest.fn(async userId => (pushTo.includes(userId) ? 1 : 0)),
  email: jest.fn(async () => emailWorks)
});

describe('sendLineupReminders', () => {
  it('uses push when a device receives it and email otherwise', async () => {
    const prisma = fakePrisma([team('anna'), team('bruno')]);
    const out = channels({ pushTo: ['anna'] });
    const run = await sendLineupReminders(prisma, { now: FRIDAY, channels: out });

    expect(run).toMatchObject({ slot: 'DAY_BEFORE', missing: 2, push: 1, email: 1, failed: 0 });
    expect(out.email.mock.calls.map(([to]) => to)).toEqual(['bruno@example.com']);
    expect([...prisma.sent]).toEqual([['anna|r1|DAY_BEFORE', 'push'], ['bruno|r1|DAY_BEFORE', 'email']]);
  });

  it('sends each reminder once even when the schedule fires again or twice together', async () => {
    const prisma = fakePrisma([team('anna')]);
    const out = channels();
    await Promise.all([1, 2].map(() => sendLineupReminders(prisma, { now: FRIDAY, channels: out })));
    await sendLineupReminders(prisma, { now: FRIDAY, channels: out });
    expect(out.email).toHaveBeenCalledTimes(1);

    await sendLineupReminders(prisma, { now: SATURDAY, channels: out });
    expect(out.email).toHaveBeenCalledTimes(2);
  });

  it('tries again on the next run when no channel worked', async () => {
    const prisma = fakePrisma([team('anna')]);
    expect(await sendLineupReminders(prisma, { now: FRIDAY, channels: channels({ emailWorks: false }) }))
      .toMatchObject({ email: 0, failed: 1 });
    expect(prisma.sent.size).toBe(0);
    expect(await sendLineupReminders(prisma, { now: FRIDAY, channels: channels() })).toMatchObject({ email: 1, failed: 0 });
  });

  it('falls back to email when push throws, and one failure does not stop the others', async () => {
    const prisma = fakePrisma([team('anna'), team('bruno'), team('carla')]);
    const out = channels();
    out.push.mockImplementation(async userId => { if (userId === 'anna') throw new Error('rete'); return 0; });
    out.email.mockImplementation(async to => { if (to.startsWith('bruno')) throw new Error('posta'); return true; });
    expect(await sendLineupReminders(prisma, { now: FRIDAY, channels: out })).toMatchObject({ email: 2, failed: 1 });
    expect([...prisma.sent.keys()]).toEqual(['anna|r1|DAY_BEFORE', 'carla|r1|DAY_BEFORE']);
  });

  it('leaves alone who has lined up, and writes one message for several teams', async () => {
    const prisma = fakePrisma([
      team('anna', { lineups: [{ raceId: 'r1' }] }),
      team('bruno'), team('bruno', { id: 'team-2', name: 'Seconda' })
    ]);
    const out = channels();
    expect(await sendLineupReminders(prisma, { now: FRIDAY, channels: out })).toMatchObject({ missing: 1, email: 1 });
    expect(out.push.mock.calls[0][1].body).toContain('Mancano 2 squadre: Team bruno (Lega), Seconda (Lega).');
  });

  it('skips a cancelled GP and one that has already closed', async () => {
    const cancelled = { ...RACE, id: 'x', cancellations: ['MOTOGP', 'MOTO2', 'MOTO3'].map(category => ({ category, session: 'RACE' })) };
    const next = { ...RACE, id: 'r2', name: 'GRAND PRIX OF FRANCE', startDate: new Date('2027-05-14T00:00:00Z'), sprintDate: new Date('2027-05-15T13:00:00Z') };
    expect(await sendLineupReminders(fakePrisma([team('anna')], [cancelled, next]), { now: FRIDAY, channels: channels() }))
      .toMatchObject({ race: 'GRAND PRIX OF FRANCE', slot: null, missing: 0 });
    expect(await sendLineupReminders(fakePrisma([team('anna')], [RACE, next]), { now: new Date('2027-05-08T14:00:00Z'), channels: channels() }))
      .toMatchObject({ race: 'GRAND PRIX OF FRANCE', slot: null });
  });

  it('shows who would be reminded without sending in a dry run', async () => {
    const prisma = fakePrisma([team('anna')]);
    const out = channels();
    const run = await sendLineupReminders(prisma, { now: new Date('2027-05-01T10:00:00Z'), dryRun: true, channels: out });
    expect(run).toMatchObject({ slot: null, missing: 1 });
    expect(run.preview[0]).toMatchObject({ username: 'anna', path: '/teams/team-anna/lineup/r1' });
    expect(out.email).not.toHaveBeenCalled();
    expect(prisma.sent.size).toBe(0);
  });
});
