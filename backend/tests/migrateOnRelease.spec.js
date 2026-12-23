const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { scripts } = require('../../package.json');

// Al posto di npm c'è un finto comando che annota come viene chiamato: nessun database viene mai contattato
function release(environment, exitCode = 0) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'release-'));
  const log = path.join(folder, 'calls');
  fs.writeFileSync(path.join(folder, 'npm'), `#!/bin/sh\necho "$@" >> "${log}"\nexit ${exitCode}\n`, { mode: 0o755 });

  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [path.join(__dirname, '../scripts/migrateOnRelease.js')],
    { encoding: 'utf8', env: { PATH: `${folder}:${process.env.PATH}`, ...(environment && { VERCEL_ENV: environment }) } }
  );
  const calls = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : [];
  fs.rmSync(folder, { recursive: true });

  return { status, calls, output: stdout + stderr };
}

describe('migrazioni nei rilasci di Vercel', () => {
  it('le applica in produzione', () => {
    expect(release('production')).toMatchObject({ status: 0, calls: ['run prisma:deploy'] });
  });

  it.each(['preview', 'development'])('non tocca il database in un rilascio %s', (environment) => {
    expect(release(environment)).toMatchObject({ status: 0, calls: [] });
  });

  it('ferma il rilascio se una migrazione fallisce', () => {
    expect(release('production', 1).status).toBe(1);
  });

  it('ferma il rilascio, senza toccare il database, se non sa in che ambiente si trova', () => {
    const { status, calls, output } = release(undefined);

    expect({ status, calls }).toEqual({ status: 1, calls: [] });
    expect(output).toContain('Enable access to System Environment Variables');
  });

  it('è l\'ultimo passo della build e nessun altro comando applica migrazioni', () => {
    expect(scripts['vercel-build'].split(' && ').pop()).toBe('npm run prisma:release');
    expect(Object.keys(scripts).filter((name) => /migrate deploy|prisma:deploy/.test(scripts[name]))).toEqual(['prisma:deploy']);
  });
});
