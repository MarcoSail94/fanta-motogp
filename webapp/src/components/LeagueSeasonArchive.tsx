// webapp/src/components/LeagueSeasonArchive.tsx
import React, { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Paper,
  TextField,
  Typography,
} from '@mui/material';
import { Archive } from '@mui/icons-material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { archiveLeagueSeason } from '../services/api';
import { queryKeys } from '../services/queryKeys';
import { useNotification } from '../contexts/NotificationContext';

interface LeagueSeasonArchiveProps {
  leagueId: string;
  currentSeason: number;
}

export const LeagueSeasonArchive: React.FC<LeagueSeasonArchiveProps> = ({ leagueId, currentSeason }) => {
  const { notify } = useNotification();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const nextSeason = currentSeason + 1;
  const confirmPhrase = `ARCHIVIA ${currentSeason}`;

  const archiveMutation = useMutation({
    mutationFn: () => archiveLeagueSeason(leagueId, {
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    }),
    onSuccess: (data) => {
      setOpen(false);
      setConfirmText('');
      notify(data.message || `Stagione ${currentSeason} archiviata.`, 'success');
      [
        queryKeys.leagues.root,
        queryKeys.leagues.mine,
        queryKeys.leagues.seasonsRoot,
        queryKeys.teams.mine,
        queryKeys.teams.root,
        queryKeys.teams.myInLeagueRoot,
      ].forEach(queryKey => queryClient.invalidateQueries({ queryKey }));
    },
  });

  const errorMessage = (archiveMutation.error as any)?.response?.data?.error
    || (archiveMutation.error ? "Errore durante l'archiviazione della stagione" : null);

  const closeDialog = () => {
    if (archiveMutation.isPending) return;
    setOpen(false);
    archiveMutation.reset();
  };

  return (
    <Paper elevation={3} sx={{ mt: 4, p: 3, border: 1, borderColor: 'warning.main' }}>
      <Typography variant="h6" gutterBottom>
        Chiudi la stagione {currentSeason}
      </Typography>
      <Typography variant="body2" paragraph>
        A fine campionato archivia la stagione per iniziare il {nextSeason}:
      </Typography>
      <ul>
        <li><Typography variant="body2">La classifica finale e le rose del {currentSeason} vengono salvate nell'albo d'oro.</Typography></li>
        <li><Typography variant="body2">Punteggi e formazioni del {currentSeason} restano consultabili.</Typography></li>
        <li><Typography variant="body2">Le rose si svuotano, i crediti tornano al budget iniziale e il mercato si apre.</Typography></li>
        <li><Typography variant="body2">La classifica riparte da zero con le gare del {nextSeason}. Utenti e team restano iscritti.</Typography></li>
      </ul>
      <Button
        variant="contained"
        color="warning"
        startIcon={<Archive />}
        onClick={() => setOpen(true)}
        sx={{ mt: 1 }}
      >
        Archivia e inizia il {nextSeason}
      </Button>

      <Dialog open={open} onClose={closeDialog}>
        <DialogTitle>Archiviare la stagione {currentSeason}?</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 3 }}>
            Le rose attuali verranno svuotate e ogni squadra dovrà rifarla per il {nextSeason}.
            La stagione si può archiviare solo dopo l'ultimo GP del {currentSeason}.
          </DialogContentText>

          <Typography variant="subtitle2" gutterBottom>Date della stagione {nextSeason} (opzionali):</Typography>
          <Box sx={{ display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap' }}>
            <TextField
              label="Inizio stagione"
              type="date"
              InputLabelProps={{ shrink: true }}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              size="small"
            />
            <TextField
              label="Fine stagione"
              type="date"
              InputLabelProps={{ shrink: true }}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              size="small"
            />
          </Box>

          <Alert severity="info" sx={{ mb: 2 }}>
            Per confermare, digita <strong>{confirmPhrase}</strong>.
          </Alert>
          <TextField
            fullWidth
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={confirmPhrase}
            error={confirmText.length > 0 && confirmText !== confirmPhrase}
            autoFocus
          />
          {errorMessage && <Alert severity="error" sx={{ mt: 2 }}>{errorMessage}</Alert>}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog} disabled={archiveMutation.isPending}>Annulla</Button>
          <Button
            onClick={() => archiveMutation.mutate()}
            color="warning"
            variant="contained"
            disabled={confirmText !== confirmPhrase || archiveMutation.isPending}
          >
            {archiveMutation.isPending ? 'Archiviazione...' : `Archivia ${currentSeason}`}
          </Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
};
