import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, Switch
} from '@mui/material';
import { Sync } from '@mui/icons-material';
import { triggerRaceDataRefresh } from '../../services/api';
import { queryKeys } from '../../services/queryKeys';
import { useNotification } from '../../contexts/NotificationContext';

interface RaceRefreshDialogProps {
  raceId: string;
  open: boolean;
  onClose: () => void;
}

// Cancella i risultati della gara e li fa riscaricare dai processi a matrice su GitHub Actions
export function RaceRefreshDialog({ raceId, open, onClose }: RaceRefreshDialogProps) {
  const queryClient = useQueryClient();
  const { notify } = useNotification();
  const [recalculateScores, setRecalculateScores] = useState(true);

  const refreshMutation = useMutation({
    mutationFn: () => triggerRaceDataRefresh(raceId, {
      recalculateScores,
      clearExistingResults: true,
    }),
    onSuccess: (data) => {
      notify(data?.message || 'Refresh dati avviato', 'success');
      onClose();
      queryClient.invalidateQueries({ queryKey: queryKeys.races.detail(raceId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.races.results(raceId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.races.qualifying(raceId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.races.stats(raceId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.races.practiceRoot });
    },
    onError: (error: any) => {
      notify(error.response?.data?.error || 'Errore durante l\'avvio del refresh dati', 'error');
    },
  });

  return (
    <Dialog
      open={open}
      onClose={() => !refreshMutation.isPending && onClose()}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle>Aggiorna dati gara</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Alert severity="warning" variant="outlined">
            Verranno cancellati i risultati esistenti della gara e rilanciata la matrix di sync su GitHub Actions.
          </Alert>
          <FormControlLabel
            control={
              <Switch
                checked={recalculateScores}
                onChange={(event) => setRecalculateScores(event.target.checked)}
              />
            }
            label="Ricalcola giornata al termine"
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={refreshMutation.isPending}>
          Annulla
        </Button>
        <Button
          variant="contained"
          color="secondary"
          startIcon={<Sync />}
          onClick={() => refreshMutation.mutate()}
          disabled={refreshMutation.isPending}
        >
          {refreshMutation.isPending ? 'Avvio...' : 'Avvia refresh'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
