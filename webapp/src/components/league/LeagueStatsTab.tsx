// webapp/src/components/league/LeagueStatsTab.tsx
// Statistiche di una stagione della lega: chi vince le giornate, con quali piloti e in quali categorie
import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  CircularProgress,
  Divider,
  Grid,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { BarChart, ChevronRight, EmojiEvents, Insights, SportsMotorsports, SportsScore } from '@mui/icons-material';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getLeagueStats } from '../../services/api';
import { queryKeys } from '../../services/queryKeys';
import type { Category, LeagueTeamStats, RoundWinner } from '../../types';
import { categoryLabel } from '../../utils/categories';
import { decimal, roundsText } from '../../utils/numbers';
import { shortRaceName } from '../../utils/raceNames';
import { TopRiders } from '../TopRiders';
import { EmptyState } from '../ui/EmptyState';
import { StatCard } from '../ui/StatCard';

const CATEGORIES: Category[] = ['MOTOGP', 'MOTO2', 'MOTO3'];
const RECENT_ROUNDS = 5;
// Lo stesso blu dei grafici dei piloti
const BAR_COLOR = '#338ced';

function TeamWins({ teams, userId }: { teams: LeagueTeamStats[]; userId?: string }) {
  const mostWins = Math.max(...teams.map(team => team.wins));

  return (
    <StatCard title="Giornate vinte" icon={<EmojiEvents color="warning" />}>
      <Stack spacing={1.5}>
        {teams.map(team => (
          <Box key={team.teamId}>
            <Stack direction="row" spacing={1} alignItems="baseline" justifyContent="space-between">
              <Typography variant="body2" fontWeight={team.userId === userId ? 900 : 600} noWrap>
                {team.teamName}{team.userId === userId && ' (tu)'}
              </Typography>
              <Typography fontWeight={900} sx={{ fontVariantNumeric: 'tabular-nums' }}>{team.wins}</Typography>
            </Stack>
            <Box aria-hidden sx={{ height: 6, my: 0.5, borderRadius: 1, bgcolor: 'rgba(255,255,255,0.08)' }}>
              <Box sx={{ height: '100%', width: `${(team.wins / mostWins) * 100}%`, borderRadius: 1, bgcolor: BAR_COLOR }} />
            </Box>
            <Typography variant="caption" color="text.secondary" component="div">
              media {decimal(team.average)}
              {team.best !== null && ` · migliore ${decimal(team.best)}`}
              {team.worst !== null && ` · peggiore ${decimal(team.worst)}`}
            </Typography>
          </Box>
        ))}
      </Stack>
    </StatCard>
  );
}

function RoundWinners({ winners, onOpenRace }: { winners: RoundWinner[]; onOpenRace?: (raceId: string) => void }) {
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? winners : winners.slice(0, RECENT_ROUNDS);

  return (
    <StatCard title="Vincitori di giornata" icon={<SportsScore color="primary" />}>
      <Stack divider={<Divider />}>
        {shown.map(({ raceId, name, round, points, teams, margin }) => (
          <ButtonBase
            key={raceId}
            disabled={!onOpenRace}
            onClick={() => onOpenRace?.(raceId)}
            sx={{ width: '100%', py: 1, gap: 1.5, textAlign: 'left', justifyContent: 'space-between', borderRadius: 1 }}
          >
            <Box sx={{ flexShrink: 0, maxWidth: '45%' }}>
              <Typography variant="body2" fontWeight={800} noWrap>{shortRaceName(name)}</Typography>
              <Typography variant="caption" color="text.secondary" component="div">R{round}</Typography>
            </Box>
            <Box sx={{ minWidth: 0, flexGrow: 1, textAlign: 'right' }}>
              <Typography variant="body2" fontWeight={800} noWrap>{teams.map(team => team.teamName).join(', ')}</Typography>
              <Typography variant="caption" color="text.secondary" component="div" noWrap>
                {decimal(points)} pt, {margin === null ? 'a pari merito' : `${decimal(margin)} meno del 2°`}
              </Typography>
            </Box>
            {onOpenRace && <ChevronRight fontSize="small" sx={{ color: 'text.secondary', flexShrink: 0 }} />}
          </ButtonBase>
        ))}
      </Stack>
      {winners.length > RECENT_ROUNDS && (
        <Button size="small" fullWidth onClick={() => setShowAll(!showAll)} sx={{ mt: 1 }}>
          {showAll ? 'Mostra solo le ultime' : `Mostra tutte e ${winners.length}`}
        </Button>
      )}
    </StatCard>
  );
}

function CategoryAverages({ teams, userId }: { teams: LeagueTeamStats[]; userId?: string }) {
  const rows = [...teams]
    .sort((a, b) => a.average - b.average)
    .map(({ byCategory, average, ...team }) => ({ ...team, values: [...CATEGORIES.map(category => byCategory[category]), average] }));
  // Il più basso di ogni colonna e la media delle squadre
  const columns = [...CATEGORIES.map(categoryLabel), 'Totale'].map((label, index) => {
    const values = rows.map(row => row.values[index]).filter((value): value is number => value !== null);
    return {
      label,
      best: values.length > 0 ? Math.min(...values) : null,
      average: values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
    };
  });
  const comparable = rows.length > 1;

  return (
    <StatCard title="Punti medi per categoria" icon={<Insights color="primary" />}>
      <Table
        size="small"
        aria-label="Punti medi a giornata di ogni squadra, per categoria"
        sx={{
          '& .MuiTableCell-root': { px: { xs: 0.5, sm: 2 }, fontSize: { xs: '0.8rem', sm: '0.875rem' }, fontVariantNumeric: 'tabular-nums' },
          '& .MuiTableCell-root:first-of-type': { pl: 0 },
        }}
      >
        <TableHead>
          <TableRow>
            <TableCell>Team</TableCell>
            {columns.map(({ label }) => <TableCell key={label} align="right">{label}</TableCell>)}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(row => (
            <TableRow key={row.teamId}>
              {/* Il nome si accorcia per lasciare sempre posto ai numeri */}
              <TableCell sx={{ width: '100%', maxWidth: 0, fontWeight: row.userId === userId ? 900 : 600 }}>
                <Typography variant="inherit" noWrap title={row.teamName}>{row.teamName}</Typography>
              </TableCell>
              {columns.map(({ label, best }, index) => {
                const isBest = comparable && row.values[index] !== null && row.values[index] === best;
                return (
                  <TableCell key={label} align="right" sx={isBest ? { color: 'success.main', fontWeight: 900 } : undefined}>
                    {decimal(row.values[index])}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
          {comparable && (
            <TableRow sx={{ '& .MuiTableCell-root': { color: 'text.secondary', borderBottom: 0 } }}>
              <TableCell>Media</TableCell>
              {columns.map(({ label, average }) => <TableCell key={label} align="right">{decimal(average)}</TableCell>)}
            </TableRow>
          )}
        </TableBody>
      </Table>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
        Punti dei due piloti schierati in ogni categoria, in media a giornata.{comparable && ' In verde la squadra migliore.'}
      </Typography>
    </StatCard>
  );
}

interface LeagueStatsTabProps {
  leagueId: string;
  userId?: string;
  // Apre formazioni e punti di una giornata
  onOpenRace: (raceId: string) => void;
}

export function LeagueStatsTab({ leagueId, userId, onOpenRace }: LeagueStatsTabProps) {
  const [selectedSeason, setSelectedSeason] = useState<number | null>(null);
  const { data, isLoading, isPlaceholderData } = useQuery({
    queryKey: queryKeys.leagues.stats(leagueId, selectedSeason),
    queryFn: () => getLeagueStats(leagueId, selectedSeason ?? undefined),
    // Cambiando stagione resta la vista precedente, attenuata, finché arrivano i dati nuovi
    placeholderData: keepPreviousData,
  });

  if (isLoading) {
    return <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>;
  }

  if (!data) {
    return <Alert severity="warning">Statistiche temporaneamente non disponibili.</Alert>;
  }

  const { season, seasons, currentSeason, stats } = data;

  if (!stats) {
    return (
      <EmptyState
        icon={<BarChart sx={{ fontSize: 46 }} />}
        title="Statistiche in arrivo"
        description="Compaiono con i punteggi della prima giornata."
      />
    );
  }

  return (
    <Box sx={{ opacity: isPlaceholderData ? 0.55 : 1, transition: 'opacity 0.2s ease' }}>
      <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
        {seasons.length > 1 && (
          <ToggleButtonGroup
            exclusive
            size="small"
            value={season}
            onChange={(_, value) => value !== null && setSelectedSeason(value)}
            aria-label="Stagione"
          >
            {seasons.map(year => (
              <ToggleButton key={year} value={year} sx={{ px: 2, fontWeight: 800 }}>{year}</ToggleButton>
            ))}
          </ToggleButtonGroup>
        )}
        <Typography variant="body2" color="text.secondary">
          Stagione {season}, {roundsText(stats.roundsPlayed)}. Vince chi fa meno punti.
        </Typography>
      </Stack>

      <Grid container spacing={2}>
        {stats.winners.length > 0 && (
          <>
            <Grid size={{ xs: 12, md: 6 }}>
              <TeamWins teams={stats.teams} userId={userId} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              {/* La scheda delle formazioni ha solo le gare della stagione in corso */}
              <RoundWinners key={season} winners={stats.winners} onOpenRace={season === currentSeason ? onOpenRace : undefined} />
            </Grid>
          </>
        )}
        <Grid size={12}>
          <StatCard title="Piloti migliori" icon={<SportsMotorsports color="secondary" />}>
            <TopRiders riders={stats.riders} showTeam />
          </StatCard>
        </Grid>
        <Grid size={12}>
          <CategoryAverages teams={stats.teams} userId={userId} />
        </Grid>
      </Grid>
    </Box>
  );
}
