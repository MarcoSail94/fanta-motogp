// webapp/src/pages/RaceDetailPage.tsx
import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert, Box, Card, CircularProgress, Grid, Tab, Tabs, Typography, useMediaQuery, useTheme } from '@mui/material';
import { Block, EmojiEvents, Flag, Speed, SportsScore } from '@mui/icons-material';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';
import { getRaceById, getRaceStats } from '../services/api';
import { queryKeys } from '../services/queryKeys';
import { useCanRefreshRace } from '../hooks/useCanRefreshRace';
import { useRaceResults } from '../hooks/useRaceResults';
import { CategoryFilter } from '../components/race/RaceFilters';
import { RaceHeader } from '../components/race/RaceHeader';
import { RaceInfoTab } from '../components/race/RaceInfoTab';
import { RaceRefreshDialog } from '../components/race/RaceRefreshDialog';
import { RaceResultsTab } from '../components/race/RaceResultsTab';
import { RaceStatsPanel } from '../components/race/RaceStatsPanel';
import { MetricTile } from '../components/ui/MetricTile';
import type { Category } from '../types';
import { categoryLabel } from '../utils/categories';
import { getRaceCancellationNotice, isSessionCancelled } from '../utils/raceCancellation';
import { getGpDate, getSprintDate } from '../utils/raceDates';
import type { RaceSession } from '../utils/raceSessions';

function TabPanel({ children, value, index }: { children: ReactNode; value: number; index: number }) {
  return (
    <Box role="tabpanel" hidden={value !== index}>
      {value === index && <Box sx={{ p: { xs: 2, sm: 3 } }}>{children}</Box>}
    </Box>
  );
}

export default function RaceDetailPage() {
  const { raceId } = useParams<{ raceId: string }>();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isTablet = useMediaQuery(theme.breakpoints.down('md'));

  const [tabValue, setTabValue] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<Category>('MOTOGP');
  const [selectedSession, setSelectedSession] = useState<RaceSession>('race');
  const [expandedResultKey, setExpandedResultKey] = useState<string | null>(null);
  const [refreshDialogOpen, setRefreshDialogOpen] = useState(false);

  const { data: raceData, isLoading: loadingRace } = useQuery({
    queryKey: queryKeys.races.detail(raceId),
    queryFn: () => getRaceById(raceId!),
    enabled: !!raceId,
  });

  // Statistiche del GP: si caricano solo quando si apre la scheda
  const { data: raceStatsData, isLoading: loadingRaceStats } = useQuery({
    queryKey: queryKeys.races.stats(raceId),
    queryFn: () => getRaceStats(raceId!),
    enabled: !!raceId && tabValue === 2,
  });

  const { results, isLoading: loadingResults } = useRaceResults(raceId, !!raceData, selectedSession, selectedCategory);
  const canRefreshRaceData = useCanRefreshRace(raceData?.race);

  if (loadingRace) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight={400}>
        <CircularProgress />
      </Box>
    );
  }

  if (!raceData?.race) {
    return <Alert severity="error">Gara non trovata</Alert>;
  }

  const race = raceData.race;
  const gpDate = getGpDate(race);
  const sprintDate = getSprintDate(race);
  const hasSprint = !!sprintDate;
  const cancellationNotice = getRaceCancellationNotice(race);

  const changeCategory = (category: Category) => {
    setSelectedCategory(category);
    // La Sprint Qualifying esiste solo in MotoGP
    if (category !== 'MOTOGP' && selectedSession === 'spq') setSelectedSession('qualifying');
  };

  return (
    <Box className="fade-in" sx={{ pb: 2 }}>
      <RaceHeader
        race={race}
        isMobile={isMobile}
        onRefresh={canRefreshRaceData ? () => setRefreshDialogOpen(true) : undefined}
      />

      {cancellationNotice && (
        <Alert severity={cancellationNotice.severity} icon={<Block />} sx={{ mb: 2 }}>
          <Typography fontWeight={900}>{cancellationNotice.title}</Typography>
          <Typography variant="body2">{cancellationNotice.description}</Typography>
        </Alert>
      )}

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile label="Stagione" value={race.season} helper="campionato" icon={<Flag />} />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile label="GP" value={format(gpDate, 'dd MMM', { locale: it })} helper="gara principale" icon={<SportsScore />} tone="secondary" />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile label="Sprint" value={sprintDate ? format(sprintDate, 'dd MMM', { locale: it }) : '-'} helper={hasSprint ? 'weekend sprint' : 'non prevista'} icon={<Speed />} tone={hasSprint ? 'warning' : 'info'} />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile label="Risultati" value={results.length || '-'} helper={`${selectedSession.toUpperCase()} ${categoryLabel(selectedCategory)}`} icon={<EmojiEvents />} tone={results.length ? 'success' : 'primary'} />
        </Grid>
      </Grid>

      <Card>
        <Tabs
          value={tabValue}
          onChange={(_, v) => setTabValue(v)}
          variant={isMobile ? 'fullWidth' : 'standard'}
        >
          <Tab label="Risultati" />
          <Tab label="Info gara" />
          <Tab label="Statistiche" />
        </Tabs>

        <TabPanel value={tabValue} index={0}>
          <RaceResultsTab
            race={race}
            hasSprint={hasSprint}
            session={selectedSession}
            onSessionChange={(session) => {
              setSelectedSession(session);
              setExpandedResultKey(null);
            }}
            category={selectedCategory}
            onCategoryChange={(category) => {
              changeCategory(category);
              setExpandedResultKey(null);
            }}
            results={results}
            isLoading={loadingResults}
            expandedKey={expandedResultKey}
            onToggleResult={(key) => setExpandedResultKey((current) => current === key ? null : key)}
            isMobile={isMobile}
            isTablet={isTablet}
          />
        </TabPanel>

        <TabPanel value={tabValue} index={1}>
          <RaceInfoTab race={race} hasSprint={hasSprint} />
        </TabPanel>

        <TabPanel value={tabValue} index={2}>
          <Box sx={{ mb: 2 }}>
            <CategoryFilter value={selectedCategory} onChange={changeCategory} />
          </Box>
          {loadingRaceStats ? (
            <Box display="flex" justifyContent="center" py={4}><CircularProgress /></Box>
          ) : (
            <RaceStatsPanel
              category={selectedCategory}
              stats={raceStatsData?.categories?.[selectedCategory] ?? null}
              fanta={raceStatsData?.fanta ?? null}
              cancelled={isSessionCancelled(race, selectedCategory, 'RACE')}
            />
          )}
        </TabPanel>
      </Card>

      <RaceRefreshDialog raceId={race.id} open={refreshDialogOpen} onClose={() => setRefreshDialogOpen(false)} />
    </Box>
  );
}
