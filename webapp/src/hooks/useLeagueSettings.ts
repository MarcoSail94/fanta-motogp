import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateLeagueSettings } from '../services/api';
import { queryKeys } from '../services/queryKeys';
import { useNotification } from '../contexts/NotificationContext';

// Impostazioni modificabili dall'admin della lega, tenute dalla pagina per non perderle cambiando scheda
export function useLeagueSettings(leagueId: string | undefined, leagueData: any) {
  const queryClient = useQueryClient();
  const { notify } = useNotification();
  const [teamsLocked, setTeamsLocked] = useState(false);
  const [lineupVisibility, setLineupVisibility] = useState('AFTER_DEADLINE');

  const mutation = useMutation({
    mutationFn: (settings: { teamsLocked: boolean; lineupVisibility: string }) => updateLeagueSettings(leagueId!, settings),
    onSuccess: () => {
      notify('Impostazioni aggiornate con successo', 'success');
      queryClient.invalidateQueries({ queryKey: queryKeys.leagues.detail(leagueId) });
    },
    onError: (error: any) => {
      notify(error.response?.data?.error || 'Errore aggiornamento impostazioni', 'error');
    }
  });

  // Inizializza settings da dati lega
  useEffect(() => {
    if (leagueData?.league) {
      setTeamsLocked(leagueData.league.teamsLocked || false);
      setLineupVisibility(leagueData.league.lineupVisibility || 'AFTER_DEADLINE');
    }
  }, [leagueData]);

  return {
    teamsLocked,
    setTeamsLocked,
    lineupVisibility,
    setLineupVisibility,
    save: () => mutation.mutate({ teamsLocked, lineupVisibility }),
    isSaving: mutation.isPending,
  };
}
