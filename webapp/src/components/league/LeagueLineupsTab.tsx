import { useMemo, useState } from 'react';
import { Alert, Box, CircularProgress, FormControl, Grid, InputLabel, MenuItem, Paper, Select, Typography } from '@mui/material';
import { Block } from '@mui/icons-material';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { ScoreBreakdownDialog } from '../ScoreBreakdownDialog';
import { TeamLineupCard, toScoreValue } from './TeamLineupCard';
import { getGpDate } from '../../utils/raceDates';
import { getRaceCancellationNotice } from '../../utils/raceCancellation';

interface LeagueLineupsTabProps {
  races: any[];
  selectedRaceId: string | null;
  onSelectRace: (raceId: string) => void;
  lineupsData: any;
  isLoading: boolean;
  isMobile: boolean;
}

// Formazioni e punti di tutti i team in una gara
export function LeagueLineupsTab({ races, selectedRaceId, onSelectRace, lineupsData, isLoading, isMobile }: LeagueLineupsTabProps) {
  const [showScoreBreakdown, setShowScoreBreakdown] = useState(false);
  const [selectedLineup, setSelectedLineup] = useState<any>(null);

  const displayedLineups = useMemo(() => {
    const raceLineups = lineupsData?.lineups || [];
    return [...raceLineups].sort((a: any, b: any) => toScoreValue(a.totalPoints) - toScoreValue(b.totalPoints));
  }, [lineupsData]);
  const raceCancellationNotice = getRaceCancellationNotice(lineupsData?.raceStatus);

  const handleShowScoreBreakdown = (lineup: any) => {
    setSelectedLineup(lineup);
    setShowScoreBreakdown(true);
  };

  return (
    <>
      {/* Selettore Gara */}
      <Paper className="liquid-glass-nav" sx={{ p: 1.5, mb: 2.5 }}>
        <FormControl fullWidth size={isMobile ? "small" : "medium"}>
          <InputLabel>Seleziona Gara</InputLabel>
          <Select
            value={selectedRaceId || ''}
            onChange={(e) => onSelectRace(e.target.value)}
            label="Seleziona Gara"
          >
            {races.map((race) => {
              const notice = getRaceCancellationNotice(race);
              return (
                <MenuItem key={race.id} value={race.id}>
                  {race.name} - {format(getGpDate(race), 'dd MMM', { locale: it })}
                  {notice && ` · ${notice.shortLabel}`}
                </MenuItem>
              );
            })}
          </Select>
        </FormControl>
      </Paper>

      {lineupsData?.message && (
        <Alert severity="info" variant="outlined" sx={{ mb: 2 }}>
          {lineupsData.message}
        </Alert>
      )}

      {raceCancellationNotice && (
        <Alert severity={raceCancellationNotice.severity} icon={<Block />} sx={{ mb: 2 }}>
          <Typography variant="body2" fontWeight={900}>{raceCancellationNotice.title}</Typography>
          <Typography variant="body2">{raceCancellationNotice.description}</Typography>
        </Alert>
      )}

      {isLoading ? (
        <Box display="flex" justifyContent="center" p={4}>
          <CircularProgress />
        </Box>
      ) : displayedLineups.length === 0 ? (
        <Alert severity="info" variant="outlined">
          Nessuna lineup disponibile per questa gara.
        </Alert>
      ) : (
        <Grid container spacing={isMobile ? 2 : 3}>
          {displayedLineups.map((teamLineup: any, index: number) => (
            <Grid key={teamLineup.teamId} size={{ xs: 12, md: 6 }}>
              <TeamLineupCard
                teamLineup={teamLineup}
                index={index}
                isMobile={isMobile}
                onShowScores={() => handleShowScoreBreakdown(teamLineup)}
              />
            </Grid>
          ))}
        </Grid>
      )}

      <ScoreBreakdownDialog
        open={showScoreBreakdown}
        onClose={() => setShowScoreBreakdown(false)}
        lineupData={selectedLineup}
      />
    </>
  );
}
