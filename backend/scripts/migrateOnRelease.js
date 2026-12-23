// Ultimo passo della build di Vercel: applica al database le migrazioni nuove, prima che vada online il codice che le usa.
// Solo nei rilasci di produzione: le anteprime possono avere lo stesso database e non devono cambiarlo.
// Gli script sui dati (backfill e simili) restano da lanciare a mano.
const { spawnSync } = require('child_process');

const environment = process.env.VERCEL_ENV;

if (!environment) {
  // Saltare in silenzio pubblicherebbe codice che cerca colonne non ancora create: meglio fermare il rilascio
  console.error(
    '❌ Manca VERCEL_ENV: non so se questo è un rilascio di produzione, quindi non tocco il database.\n' +
    '   Su Vercel: Environment Variables → "Enable access to System Environment Variables".\n' +
    '   Per provare la build sul computer: VERCEL_ENV=preview npm run vercel-build'
  );
  process.exit(1);
}

if (environment !== 'production') {
  console.log(`⏭️ Migrazioni non applicate: è un rilascio "${environment}", non di produzione.`);
  process.exit(0);
}

const { status } = spawnSync('npm', ['run', 'prisma:deploy'], { stdio: 'inherit' });
process.exit(status ?? 1);
