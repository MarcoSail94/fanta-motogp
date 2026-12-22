// Regole dei promemoria per la formazione: quando inviarli, a chi e con quale testo.
// L'invio (push, email) sta in reminderDelivery.ts.

export type ReminderSlot = 'DAY_BEFORE' | 'LAST_CALL';

const TIME_ZONE = 'Europe/Rome';
const HOUR_MS = 60 * 60 * 1000;
const QUARTER_MS = 15 * 60 * 1000;
const LAST_CALL_LEAD_MS = 4 * HOUR_MS;
const ROSTER_SIZE = 9;

const romeHour = (date: Date) =>
  Number(new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', hourCycle: 'h23' }).format(date));

// Niente avvisi di notte (ora italiana)
export const isWakingHour = (date: Date) => {
  const hour = romeHour(date);
  return hour >= 8 && hour < 22;
};

// Ultimo avviso: quattro ore prima della chiusura. Se cade di notte (GP asiatici) si anticipa
// alla sera prima, lasciando margine perché la pianificazione parte entro un'ora dall'orario.
export const lastCallAt = (deadline: Date) => {
  let time = deadline.getTime() - LAST_CALL_LEAD_MS;
  for (;;) {
    const hour = romeHour(new Date(time));
    if (hour >= 8 && hour < 21) return new Date(time);
    time -= QUARTER_MS;
  }
};

// Avviso da inviare adesso, se ce n'è uno. Un giro saltato si recupera al successivo;
// passato l'orario dell'ultimo avviso, quello del giorno prima non serve più.
export const dueSlot = (deadline: Date, now: Date): ReminderSlot | null => {
  if (now >= deadline || !isWakingHour(now)) return null;
  const lastCall = lastCallAt(deadline);
  if (now >= lastCall) return 'LAST_CALL';
  return now.getTime() >= lastCall.getTime() - 24 * HOUR_MS ? 'DAY_BEFORE' : null;
};

export interface ReminderTeam {
  id: string;
  name: string;
  leagueName: string;
  riderCount: number;
  // Con il mercato chiuso una rosa incompleta la può sbloccare solo l'admin della lega
  marketClosed: boolean;
  hasLineup: boolean;
  // Ha già schierato in questa stagione: senza conferma si ripete quella formazione
  hasPreviousLineup: boolean;
}

export interface ReminderRace {
  id: string;
  name: string;
}

export interface ReminderMessage {
  title: string;
  body: string;
  path: string;
}

export const teamsToRemind = (teams: readonly ReminderTeam[]) => teams.filter(team => !team.hasLineup);

// "MOTUL GRAND PRIX OF VALENCIA" → "Valencia"
const gpName = (name: string) => {
  const place = (name.match(/ OF (?:THE )?(.+)$/i)?.[1] ?? name).replace(/ AND THE .*$/i, '').trim();
  return place.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, separator: string, letter: string) => separator + letter.toUpperCase());
};

export const formatDeadline = (deadline: Date) => {
  const day = new Intl.DateTimeFormat('it-IT', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long' }).format(deadline);
  const time = new Intl.DateTimeFormat('it-IT', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(deadline);
  return `${day} alle ${time}`;
};

const consequence = (team: ReminderTeam) => {
  if (team.riderCount < ROSTER_SIZE) {
    return team.marketClosed
      ? "rosa incompleta a mercato chiuso, chiedi all'admin della lega di riaprirlo"
      : 'rosa incompleta, completala o prendi la penalità per ogni slot vuoto';
  }
  return team.hasPreviousLineup ? "se non la cambi, vale l'ultima formazione" : 'senza formazione prendi la penalità';
};

const teamPath = (team: ReminderTeam, race: ReminderRace) => {
  if (team.riderCount >= ROSTER_SIZE) return `/teams/${team.id}/lineup/${race.id}`;
  return team.marketClosed ? '/teams' : `/teams/${team.id}/edit`;
};

const closingLine = (deadline: Date) => `Si chiude ${formatDeadline(deadline)}.`;

export const buildReminder = (
  teams: readonly ReminderTeam[],
  race: ReminderRace,
  deadline: Date,
  slot: ReminderSlot
): ReminderMessage | null => {
  const missing = teamsToRemind(teams);
  if (missing.length === 0) return null;

  const gp = gpName(race.name);
  const title = slot === 'LAST_CALL' ? `Ultime ore per schierare: GP ${gp}` : `Schiera la formazione: GP ${gp}`;
  const closing = closingLine(deadline);

  if (missing.length === 1) {
    return { title, body: `${closing} ${missing[0].name}: ${consequence(missing[0])}.`, path: teamPath(missing[0], race) };
  }
  const list = missing.map(team => `${team.name} (${team.leagueName.trim()})`).join(', ');
  return { title, body: `${closing} Mancano ${missing.length} squadre: ${list}.`, path: '/teams' };
};

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// I nomi di squadre e leghe li scrivono gli utenti: nell'HTML vanno sempre resi innocui
export const buildReminderEmail = (
  message: ReminderMessage,
  teams: readonly ReminderTeam[],
  deadline: Date,
  username: string,
  appUrl: string
) => {
  const link = `${appUrl}${message.path}`;
  const profile = `${appUrl}/profile`;
  const missing = teamsToRemind(teams);
  const lines = missing.map(team => `${team.name} (${team.leagueName.trim()}): ${consequence(team)}`);
  const closing = closingLine(deadline);
  const footer = 'Ricevi questa email perché giochi al Fanta MotoGP. Puoi disattivare i promemoria dal tuo profilo';

  return {
    subject: message.title,
    text: [`Ciao ${username},`, '', closing, ...lines.map(line => `- ${line}`), '', `Apri l'app: ${link}`, '', `${footer}: ${profile}`].join('\n'),
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1a1a23">
<p>Ciao ${escapeHtml(username)},</p>
<p><strong>${escapeHtml(closing)}</strong></p>
<ul>${lines.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 20px;background:#E60023;color:#ffffff;text-decoration:none;border-radius:8px">Apri l'app</a></p>
<p style="font-size:13px;color:#666666">${footer}: <a href="${escapeHtml(profile)}">${escapeHtml(profile)}</a></p>
</div>`,
  };
};

// Il server invia una richiesta all'indirizzo ricevuto dal browser: si accettano solo
// i servizi push dei browser, così nessuno può farlo puntare altrove
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

export const isPushEndpoint = (endpoint: unknown): endpoint is string => {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && url.port === '' && !url.username && PUSH_HOSTS.some(host => host.test(url.hostname));
  } catch {
    return false;
  }
};
