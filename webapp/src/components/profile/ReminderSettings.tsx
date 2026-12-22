// webapp/src/components/profile/ReminderSettings.tsx
import React, { useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, CircularProgress, Divider, Stack, Switch, Typography,
} from '@mui/material';
import { Email, NotificationsActive, Smartphone } from '@mui/icons-material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getNotificationSettings, NotificationSettings, sendTestNotification, updateNotificationSettings,
} from '../../services/api';
import { disablePush, enablePush, getPushState, PushState } from '../../services/pushNotifications';
import { queryKeys } from '../../services/queryKeys';
import { useAuth } from '../../contexts/AuthContext';
import { useNotification } from '../../contexts/NotificationContext';

const PUSH_TEXT: Record<PushState, string> = {
  on: 'Attive: i promemoria arrivano qui.',
  off: 'Ricevi i promemoria come notifica, anche ad app chiusa.',
  denied: 'Le hai bloccate per questo sito. Per riattivarle, consenti le notifiche nelle impostazioni del browser e ricarica la pagina.',
  'ios-install': "Su iPhone e iPad servono due passaggi: dal menu Condividi scegli «Aggiungi alla schermata Home», poi apri l'app da lì e torna su questa pagina.",
  unsupported: 'Questo browser non supporta le notifiche.',
};

const emailText = ({ emailAvailable, devices }: NotificationSettings, email = '') => {
  if (!emailAvailable) return 'Non ancora disponibile.';
  return devices > 0
    ? `Usata solo se le notifiche non arrivano: ${email}`
    : `I promemoria arrivano a ${email}`;
};

interface RowProps {
  icon: React.ReactNode;
  title: string;
  text: string;
  children?: React.ReactNode;
}

const Row: React.FC<RowProps> = ({ icon, title, text, children }) => (
  <Box display="flex" gap={2}>
    <Box color="text.secondary" pt={0.25}>{icon}</Box>
    <Box flex={1} minWidth={0}>
      <Typography variant="body1">{title}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{text}</Typography>
      {React.Children.toArray(children).length > 0 && (
        <Stack direction="row" flexWrap="wrap" gap={1} mt={1.5}>{children}</Stack>
      )}
    </Box>
  </Box>
);

export const ReminderSettings: React.FC = () => {
  const { user } = useAuth();
  const { notify } = useNotification();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  const { data: settings, isLoading } = useQuery({
    queryKey: queryKeys.auth.notifications,
    queryFn: getNotificationSettings,
  });
  const publicKey = settings?.pushPublicKey;

  const { data: pushState } = useQuery({
    queryKey: queryKeys.auth.pushDevice(user?.id),
    queryFn: () => getPushState(user!.id, publicKey!),
    enabled: !!user && !!publicKey,
  });

  const preference = useMutation({
    mutationFn: updateNotificationSettings,
    onSuccess: (saved: Pick<NotificationSettings, 'lineupReminders'>) => {
      queryClient.setQueryData<NotificationSettings>(queryKeys.auth.notifications, old => old && { ...old, ...saved });
    },
    onError: () => notify('Preferenza non salvata. Riprova.', 'error'),
  });

  // Niente useMutation per l'attivazione: la richiesta di permesso deve partire subito dal tocco
  const run = async (action: () => Promise<string | void>, fallbackError: string) => {
    setBusy(true);
    try {
      const message = await action();
      if (message) notify(message, 'success');
    } catch (error: any) {
      notify(error.response?.data?.error || fallbackError, 'error');
    } finally {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.auth.pushDevice(user?.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.auth.notifications }),
      ]);
      setBusy(false);
    }
  };

  const enable = () => run(async () => {
    if (await enablePush(user!.id, publicKey!)) return 'Notifiche attivate su questo dispositivo.';
  }, 'Attivazione non riuscita. Riprova.');
  const disable = () => run(async () => {
    await disablePush();
    return 'Notifiche disattivate su questo dispositivo.';
  }, 'Disattivazione non riuscita. Riprova.');
  const test = (channel: 'push' | 'email') =>
    run(async () => (await sendTestNotification(channel)).message, 'Prova non riuscita.');

  if (isLoading) {
    return (
      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ display: 'flex', justifyContent: 'center', py: 5 }}><CircularProgress size={28} /></CardContent>
      </Card>
    );
  }

  return (
    <Card sx={{ mb: 3 }}>
      <CardContent>
        <Typography variant="h6" gutterBottom>Promemoria</Typography>
        {!settings ? (
          <Alert severity="warning">Impostazioni dei promemoria non disponibili al momento.</Alert>
        ) : (
          <Stack spacing={2.5} divider={<Divider />}>
            <Box display="flex" alignItems="center" gap={2}>
              <Box flex={1}>
                <Row
                  icon={<NotificationsActive />}
                  title="Ricordami di schierare"
                  text="Un avviso il giorno prima e uno nelle ultime ore, solo se non hai ancora schierato."
                />
              </Box>
              <Switch
                checked={preference.isPending ? preference.variables.lineupReminders : settings.lineupReminders}
                onChange={event => preference.mutate({ lineupReminders: event.target.checked })}
                disabled={preference.isPending}
                slotProps={{ input: { 'aria-label': 'Ricordami di schierare' } }}
              />
            </Box>

            {settings.lineupReminders && publicKey && pushState && (
              <Row icon={<Smartphone />} title="Notifiche su questo dispositivo" text={PUSH_TEXT[pushState]}>
                {pushState === 'off' && (
                  <Button variant="contained" size="small" onClick={enable} disabled={busy}>Attiva</Button>
                )}
                {pushState === 'on' && (
                  <>
                    <Button variant="outlined" size="small" onClick={() => test('push')} disabled={busy}>Invia una prova</Button>
                    <Button color="inherit" size="small" onClick={disable} disabled={busy}>Disattiva</Button>
                  </>
                )}
              </Row>
            )}

            {settings.lineupReminders && (
              <Row icon={<Email />} title="Email" text={emailText(settings, user?.email)}>
                {user?.isAdmin && settings.emailAvailable && (
                  <Button variant="outlined" size="small" onClick={() => test('email')} disabled={busy}>Invia email di prova</Button>
                )}
              </Row>
            )}
          </Stack>
        )}
      </CardContent>
    </Card>
  );
};
