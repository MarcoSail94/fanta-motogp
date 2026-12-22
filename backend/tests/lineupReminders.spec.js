const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const loadTypeScriptModule = (relativePath) => {
  const filename = path.resolve(__dirname, relativePath);
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { esModuleInterop: true, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2016 },
    fileName: filename
  });
  const compiledModule = new Module(filename, module);
  compiledModule.filename = filename;
  compiledModule.paths = Module._nodeModulePaths(path.dirname(filename));
  compiledModule._compile(outputText, filename);
  return compiledModule.exports;
};

const { lastCallAt, dueSlot, buildReminder, buildReminderEmail, formatDeadline, isPushEndpoint } =
  loadTypeScriptModule('../src/services/lineupReminders.ts');

// Sprint europea alle 15:00 italiane; Thailandia alle 10:00; Giappone alle 08:00
const EUROPE = new Date('2027-05-08T13:00:00Z');
const THAILAND = new Date('2027-03-06T09:00:00Z');
const JAPAN = new Date('2027-10-16T06:00:00Z');

const team = (extra = {}) => ({
  id: 't1', name: 'Alpha', leagueName: 'TopLeague', riderCount: 9, marketClosed: false, hasLineup: false, hasPreviousLineup: true, ...extra
});
const race = { id: 'r1', name: 'PT GRAND PRIX OF THAILAND ' };

describe('lastCallAt', () => {
  it('is four hours before the deadline when that is daytime', () => {
    expect(lastCallAt(EUROPE).toISOString()).toBe('2027-05-08T09:00:00.000Z');
  });

  it('moves to the evening before for an early morning deadline', () => {
    // 20:45 italiane del venerdì, prima con l'ora solare e poi con quella legale
    expect(lastCallAt(THAILAND).toISOString()).toBe('2027-03-05T19:45:00.000Z');
    expect(lastCallAt(JAPAN).toISOString()).toBe('2027-10-15T18:45:00.000Z');
  });
});

describe('dueSlot', () => {
  it('sends one reminder the day before and one in the last hours', () => {
    expect(dueSlot(EUROPE, new Date('2027-05-07T08:30:00Z'))).toBeNull();
    expect(dueSlot(EUROPE, new Date('2027-05-07T09:30:00Z'))).toBe('DAY_BEFORE');
    expect(dueSlot(EUROPE, new Date('2027-05-08T09:30:00Z'))).toBe('LAST_CALL');
    expect(dueSlot(EUROPE, EUROPE)).toBeNull();
  });

  it('never sends at night and catches up in the morning', () => {
    expect(dueSlot(THAILAND, new Date('2027-03-06T03:00:00Z'))).toBeNull();
    expect(dueSlot(THAILAND, new Date('2027-03-06T07:30:00Z'))).toBe('LAST_CALL');
  });

  it('gives every deadline both reminders with an hourly schedule that starts late', () => {
    for (let hour = 0; hour < 24; hour++) {
      const deadline = new Date(Date.UTC(2027, 6, 10, hour));
      const slots = new Set();
      for (let run = deadline.getTime() - 72 * 3600e3; run < deadline.getTime(); run += 3600e3) {
        const late = new Date(run + 59 * 60e3);
        const utcHour = new Date(run).getUTCHours();
        if (utcHour >= 6 && utcHour <= 20) slots.add(dueSlot(deadline, late));
      }
      expect([hour, slots.has('DAY_BEFORE'), slots.has('LAST_CALL')]).toEqual([hour, true, true]);
    }
  });
});

describe('buildReminder', () => {
  it('says when lineups close and what happens otherwise', () => {
    expect(formatDeadline(THAILAND)).toBe('sabato 6 marzo alle 10:00');
    expect(buildReminder([team()], race, THAILAND, 'DAY_BEFORE')).toEqual({
      title: 'Schiera la formazione: GP Thailand',
      body: "Si chiude sabato 6 marzo alle 10:00. Alpha: se non la cambi, vale l'ultima formazione.",
      path: '/teams/t1/lineup/r1'
    });
    expect(buildReminder([team({ hasPreviousLineup: false })], race, THAILAND, 'LAST_CALL').body).toContain('prendi la penalità');
  });

  it('sends a team with an incomplete roster to the market', () => {
    const reminder = buildReminder([team({ riderCount: 0 })], race, THAILAND, 'DAY_BEFORE');
    expect(reminder.path).toBe('/teams/t1/edit');
    expect(reminder.body).toContain('rosa incompleta, completala');

    const closed = buildReminder([team({ riderCount: 0, marketClosed: true })], race, THAILAND, 'DAY_BEFORE');
    expect(closed.path).toBe('/teams');
    expect(closed.body).toContain("chiedi all'admin");
  });

  it('groups several teams and skips the ones already lined up', () => {
    const reminder = buildReminder(
      [team(), team({ id: 't2', name: 'Beta', leagueName: 'Top players ' }), team({ id: 't3', name: 'Pronta', hasLineup: true })],
      race, THAILAND, 'DAY_BEFORE'
    );
    expect(reminder.body).toBe('Si chiude sabato 6 marzo alle 10:00. Mancano 2 squadre: Alpha (TopLeague), Beta (Top players).');
    expect(reminder.path).toBe('/teams');
    expect(buildReminder([team({ hasLineup: true })], race, THAILAND, 'DAY_BEFORE')).toBeNull();
  });
});

describe('buildReminderEmail', () => {
  it('escapes names written by users and links the app and the profile', () => {
    const teams = [team({ name: '<img src=x onerror=alert(1)>' })];
    const email = buildReminderEmail(buildReminder(teams, race, THAILAND, 'DAY_BEFORE'), teams, THAILAND, 'marco<b>', 'https://app.test');
    expect(email.html).not.toContain('<img');
    expect(email.html).not.toContain('marco<b>');
    expect(email.html).toContain('https://app.test/teams/t1/lineup/r1');
    expect(email.text).toContain('https://app.test/profile');
    expect(email.text).toContain('Si chiude sabato 6 marzo alle 10:00.');
  });
});

describe('isPushEndpoint', () => {
  it('accepts browser push services only', () => {
    expect(isPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isPushEndpoint('https://web.push.apple.com/abc')).toBe(true);
    expect(isPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    for (const bad of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://fcm.googleapis.com.evil.test/x', 'https://evilpush.apple.com.test/', 'https://fcm.googleapis.com:8443/x', '', null]) {
      expect([bad, isPushEndpoint(bad)]).toEqual([bad, false]);
    }
  });
});
