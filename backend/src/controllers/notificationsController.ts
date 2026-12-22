import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { prisma } from '../lib/prisma';
import { isPushEndpoint } from '../services/lineupReminders';
import { emailConfig, pushConfig, sendEmail, sendLineupReminders, sendPushToUser } from '../services/reminderDelivery';

const MAX_DEVICES = 10;
const isKey = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{16,200}={0,2}$/.test(value);

// GET /api/notifications - Preferenze e canali disponibili
export const getNotificationSettings = async (req: AuthRequest, res: Response) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { lineupReminders: true, _count: { select: { pushSubscriptions: true } } },
    });
    if (!user) return res.status(404).json({ error: 'Utente non trovato' });

    res.json({
      lineupReminders: user.lineupReminders,
      devices: user._count.pushSubscriptions,
      emailAvailable: emailConfig() !== null,
      pushPublicKey: pushConfig()?.publicKey ?? null,
    });
  } catch (error) {
    console.error('Errore recupero notifiche:', error);
    res.status(500).json({ error: 'Errore nel recupero delle notifiche' });
  }
};

// PUT /api/notifications - Attiva o disattiva i promemoria
export const updateNotificationSettings = async (req: AuthRequest, res: Response) => {
  const { lineupReminders } = req.body ?? {};
  if (typeof lineupReminders !== 'boolean') {
    return res.status(400).json({ error: 'Preferenza non valida' });
  }
  try {
    await prisma.user.update({ where: { id: req.userId }, data: { lineupReminders } });
    res.json({ lineupReminders });
  } catch (error) {
    console.error('Errore salvataggio notifiche:', error);
    res.status(500).json({ error: 'Errore nel salvataggio della preferenza' });
  }
};

// POST /api/notifications/devices - Registra questo dispositivo per le notifiche push
export const registerDevice = async (req: AuthRequest, res: Response) => {
  const { endpoint, keys } = req.body ?? {};
  if (!isPushEndpoint(endpoint) || !isKey(keys?.p256dh) || !isKey(keys?.auth)) {
    return res.status(400).json({ error: 'Iscrizione alle notifiche non valida' });
  }
  const userId = req.userId!;
  try {
    const data = { userId, p256dh: keys.p256dh, auth: keys.auth };
    // Lo stesso browser può passare a un altro account: l'iscrizione segue chi è collegato
    await prisma.pushSubscription.upsert({ where: { endpoint }, update: data, create: { endpoint, ...data } });

    const extra = await prisma.pushSubscription.findMany({
      where: { userId }, orderBy: { createdAt: 'desc' }, skip: MAX_DEVICES, select: { id: true },
    });
    if (extra.length > 0) await prisma.pushSubscription.deleteMany({ where: { id: { in: extra.map(({ id }) => id) } } });
    res.status(201).json({ success: true });
  } catch (error) {
    console.error('Errore iscrizione notifiche:', error);
    res.status(500).json({ error: "Errore nell'attivazione delle notifiche" });
  }
};

// DELETE /api/notifications/devices - Toglie questo dispositivo
export const removeDevice = async (req: AuthRequest, res: Response) => {
  const { endpoint } = req.body ?? {};
  if (typeof endpoint !== 'string') return res.status(400).json({ error: 'Dispositivo non valido' });
  try {
    await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: req.userId } });
    res.json({ success: true });
  } catch (error) {
    console.error('Errore rimozione dispositivo:', error);
    res.status(500).json({ error: 'Errore nella disattivazione delle notifiche' });
  }
};

// POST /api/notifications/test - Prova sui propri dispositivi; l'email di prova solo per gli admin del sito,
// perché gli indirizzi non sono verificati e chiunque potrebbe registrarne uno altrui
export const sendTestNotification = async (req: AuthRequest, res: Response) => {
  try {
    const message = { title: 'Notifiche attive', body: 'Riceverai qui i promemoria per schierare la formazione.', path: '/teams' };

    if (req.body?.channel === 'email') {
      const user = await prisma.user.findUnique({ where: { id: req.userId }, select: { email: true, isAdmin: true } });
      if (!user?.isAdmin) return res.status(403).json({ error: 'Solo gli amministratori possono inviare email di prova.' });
      if (!emailConfig()) return res.status(409).json({ error: 'Email non configurata sul server.' });
      const text = "L'invio delle email del Fanta MotoGP funziona.";
      const sent = await sendEmail(user.email, { subject: 'Fanta MotoGP: email di prova', text, html: `<p>${text}</p>` });
      return sent
        ? res.json({ success: true, message: 'Email di prova inviata.' })
        : res.status(502).json({ error: "Il server di posta ha rifiutato l'invio: controlla le variabili SMTP." });
    }

    const delivered = await sendPushToUser(prisma, req.userId!, message, new Date(Date.now() + 10 * 60 * 1000));
    return delivered > 0
      ? res.json({ success: true, message: 'Notifica di prova inviata.' })
      : res.status(409).json({ error: 'Nessun dispositivo ha ricevuto la notifica: prova a riattivarla.' });
  } catch (error) {
    console.error('Errore notifica di prova:', error);
    res.status(500).json({ error: "Errore nell'invio della prova" });
  }
};

// GET /api/notifications/cron/lineup-reminders - Chiamata dalla pianificazione di Vercel.
// Con ?dryRun=1 mostra chi verrebbe avvisato, senza inviare nulla.
export const runLineupReminders = async (req: Request, res: Response) => {
  try {
    const run = await sendLineupReminders(prisma, { dryRun: req.query.dryRun === '1' });
    if (run.failed > 0) {
      console.error(`[PROMEMORIA] ${run.failed} utenti non raggiunti. Push configurate: ${pushConfig() !== null}, email: ${emailConfig() !== null}`);
    }
    console.log(`[PROMEMORIA] ${run.race ?? 'nessun GP'} ${run.slot ?? '-'}: push ${run.push}, email ${run.email}, falliti ${run.failed}, già avvisati ${run.alreadySent}`);
    res.json(run);
  } catch (error) {
    console.error('Errore invio promemoria:', error);
    res.status(500).json({ error: "Errore nell'invio dei promemoria" });
  }
};
