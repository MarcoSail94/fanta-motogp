import { Prisma, PrismaClient } from '@prisma/client';
import { summarizeRaceCancellations } from './raceCancellationService';
import { getLineupDeadline } from './raceWeekendWindow';
import {
  buildReminder,
  buildReminderEmail,
  dueSlot,
  ReminderMessage,
  ReminderSlot,
  ReminderTeam,
} from './lineupReminders';

const SEND_TIMEOUT_MS = 10000;
const USERS_PER_BATCH = 10;

export const appUrl = () => (process.env.APP_URL || 'https://fanta-motogp.vercel.app').replace(/\/$/, '');

export const pushConfig = () => {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env;
  return publicKey && privateKey ? { publicKey, privateKey, subject: process.env.VAPID_SUBJECT || appUrl() } : null;
};

export const emailConfig = () => {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass } = process.env;
  if (!host || !user || !pass) return null;
  const port = Number(process.env.SMTP_PORT) || 465;
  return { host, port, user, pass, from: process.env.SMTP_FROM || `"Fanta MotoGP" <${user}>` };
};

// Invia a tutti i dispositivi dell'utente e restituisce quanti l'hanno accettata. Un telefono spento
// la riceve quando si riaccende, ma non oltre `expiresAt`: dopo la chiusura non servirebbe più.
// Le librerie di invio si caricano solo qui: un loro problema non deve fermare il resto dell'API.
export const sendPushToUser = async (
  prisma: PrismaClient,
  userId: string,
  message: ReminderMessage,
  expiresAt: Date
): Promise<number> => {
  const vapidDetails = pushConfig();
  if (!vapidDetails) return 0;
  const subscriptions = await prisma.pushSubscription.findMany({ where: { userId } });
  if (subscriptions.length === 0) return 0;

  const { default: webpush } = await import('web-push');
  const TTL = Math.max(60, Math.round((expiresAt.getTime() - Date.now()) / 1000));
  const payload = JSON.stringify({ title: message.title, body: message.body, url: message.path });
  const outcomes = await Promise.all(subscriptions.map(async ({ id, endpoint, p256dh, auth }) => {
    try {
      await webpush.sendNotification(
        { endpoint, keys: { p256dh, auth } },
        payload,
        { vapidDetails, TTL, urgency: 'high', timeout: SEND_TIMEOUT_MS }
      );
      return true;
    } catch (error: any) {
      // 404 e 410: il browser ha revocato l'iscrizione, non serve più
      if (error?.statusCode === 404 || error?.statusCode === 410) {
        await prisma.pushSubscription.deleteMany({ where: { id } });
      } else {
        console.error(`[PUSH] Invio non riuscito (${error?.statusCode ?? error?.message ?? 'errore sconosciuto'})`);
      }
      return false;
    }
  }));
  return outcomes.filter(Boolean).length;
};

export const sendEmail = async (to: string, content: { subject: string; text: string; html: string }): Promise<boolean> => {
  const config = emailConfig();
  if (!config) return false;
  try {
    const { createTransport } = await import('nodemailer');
    const transport = createTransport({
      host: config.host,
      port: config.port,
      // Sempre cifrata: 587 passa a TLS dopo il saluto, le altre porte lo usano da subito
      secure: config.port !== 587,
      requireTLS: config.port === 587,
      auth: { user: config.user, pass: config.pass },
      connectionTimeout: SEND_TIMEOUT_MS,
      greetingTimeout: SEND_TIMEOUT_MS,
      socketTimeout: SEND_TIMEOUT_MS,
    });
    // Come oggetto l'indirizzo resta uno solo, anche se contenesse virgole
    await transport.sendMail({ from: config.from, to: { name: '', address: to }, ...content });
    return true;
  } catch (error: any) {
    console.error(`[EMAIL] Invio non riuscito (${error?.code ?? error?.message ?? 'errore sconosciuto'})`);
    return false;
  }
};

export interface ReminderChannels {
  push: (userId: string, message: ReminderMessage, expiresAt: Date) => Promise<number>;
  email: (to: string, content: { subject: string; text: string; html: string }) => Promise<boolean>;
}

export interface ReminderRun {
  race: string | null;
  deadline: Date | null;
  slot: ReminderSlot | null;
  missing: number;
  push: number;
  email: number;
  failed: number;
  alreadySent: number;
  preview?: Array<{ username: string; title: string; body: string; path: string }>;
}

const isDuplicate = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

// Avvisa chi non ha schierato per il prossimo GP: push se l'ha attivata, altrimenti email.
// Si può richiamare quante volte si vuole: ogni avviso parte una volta sola per utente.
export const sendLineupReminders = async (
  prisma: PrismaClient,
  { now = new Date(), dryRun = false, channels }: { now?: Date; dryRun?: boolean; channels?: ReminderChannels } = {}
): Promise<ReminderRun> => {
  const run: ReminderRun = { race: null, deadline: null, slot: null, missing: 0, push: 0, email: 0, failed: 0, alreadySent: 0 };
  const { push, email } = channels ?? {
    push: (userId: string, message: ReminderMessage, expiresAt: Date) => sendPushToUser(prisma, userId, message, expiresAt),
    email: sendEmail,
  };

  const upcoming = await prisma.race.findMany({
    where: { endDate: { gte: now } },
    orderBy: { startDate: 'asc' },
    take: 3,
    select: {
      id: true, name: true, season: true, startDate: true, sprintDate: true,
      cancellations: { select: { category: true, session: true } },
    },
  });
  const race = upcoming.find(item =>
    getLineupDeadline(item) > now && !summarizeRaceCancellations(item.cancellations).isCancelled
  );
  if (!race) return run;

  const deadline = getLineupDeadline(race);
  const slot = dueSlot(deadline, now);
  Object.assign(run, { race: race.name.trim(), deadline, slot });
  if (!slot && !dryRun) return run;

  // Solo le leghe già nella stagione di questo GP: le altre non possono ancora schierare
  const teams = await prisma.team.findMany({
    where: { league: { currentSeason: race.season }, user: { isActive: true, lineupReminders: true } },
    select: {
      id: true,
      name: true,
      league: { select: { name: true, teamsLocked: true } },
      user: { select: { id: true, username: true, email: true } },
      _count: { select: { riders: true } },
      lineups: { where: { race: { season: race.season } }, select: { raceId: true } },
    },
  });

  const byUser = new Map<string, { user: (typeof teams)[number]['user']; teams: ReminderTeam[] }>();
  for (const team of teams) {
    const entry = byUser.get(team.user.id) ?? { user: team.user, teams: [] };
    entry.teams.push({
      id: team.id,
      name: team.name,
      leagueName: team.league.name,
      riderCount: team._count.riders,
      marketClosed: team.league.teamsLocked,
      hasLineup: team.lineups.some(lineup => lineup.raceId === race.id),
      hasPreviousLineup: team.lineups.some(lineup => lineup.raceId !== race.id),
    });
    byUser.set(team.user.id, entry);
  }

  const recipients = [...byUser.values()].flatMap(({ user, teams: userTeams }) => {
    const message = buildReminder(userTeams, race, deadline, slot ?? 'DAY_BEFORE');
    return message ? [{ user, teams: userTeams, message }] : [];
  });
  run.missing = recipients.length;

  if (dryRun) {
    run.preview = recipients.map(({ user, message }) => ({ username: user.username, ...message }));
    return run;
  }

  const remind = async ({ user, teams: userTeams, message }: (typeof recipients)[number]) => {
    const key = { userId: user.id, raceId: race.id, slot: slot! };
    try {
      // La riga si crea prima dell'invio: due avvii insieme non mandano lo stesso avviso
      await prisma.lineupReminder.create({ data: key });
    } catch (error) {
      if (!isDuplicate(error)) throw error;
      run.alreadySent++;
      return;
    }

    let channel: 'push' | 'email' | null = null;
    try {
      // Qualunque problema con le push non deve togliere l'email
      const delivered = await push(user.id, message, deadline).catch(error => {
        console.error('[PUSH] Invio non riuscito:', error);
        return 0;
      });
      if (delivered > 0) channel = 'push';
      else if (await email(user.email, buildReminderEmail(message, userTeams, deadline, user.username, appUrl()))) channel = 'email';
    } catch (error) {
      console.error('[PROMEMORIA] Invio non riuscito:', error);
    }

    if (channel) {
      run[channel]++;
      await prisma.lineupReminder.update({ where: { userId_raceId_slot: key }, data: { channel } });
    } else {
      // Nessun canale ha funzionato: si libera la riga, così il giro successivo riprova
      run.failed++;
      await prisma.lineupReminder.delete({ where: { userId_raceId_slot: key } });
    }
  };

  for (let i = 0; i < recipients.length; i += USERS_PER_BATCH) {
    await Promise.all(recipients.slice(i, i + USERS_PER_BATCH).map(remind));
  }
  return run;
};
