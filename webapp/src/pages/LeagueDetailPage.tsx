// webapp/src/pages/LeagueDetailPage.tsx
import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, CircularProgress, Grid, useMediaQuery, useTheme } from '@mui/material';
import { EmojiEvents, Groups, SportsMotorsports, Timer } from '@mui/icons-material';
import { isPast } from 'date-fns';
import { getAllRaces, getLeagueDetails, getLeagueRaceLineups, getLineup, getMyTeamInLeague } from '../services/api';
import { queryKeys } from '../services/queryKeys';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLeagueSettings } from '../hooks/useLeagueSettings';
import { useLineupDeadline } from '../hooks/useLineupDeadline';
import { useRealTimeUpdates } from '../hooks/useRealTimeUpdates';
import { LeagueAdminTab } from '../components/league/LeagueAdminTab';
import { LeagueHeader } from '../components/league/LeagueHeader';
import { LeagueLineupsTab } from '../components/league/LeagueLineupsTab';
import { LeagueStandingsTab } from '../components/league/LeagueStandingsTab';
import { LeagueStatsTab } from '../components/league/LeagueStatsTab';
import { LeagueTabPanel } from '../components/league/LeagueTabPanel';
import { LeagueTabs } from '../components/league/LeagueTabs';
import { NextRaceCard } from '../components/league/NextRaceCard';
import { MetricTile } from '../components/ui/MetricTile';
import type { LeagueStanding } from '../components/league/MobileStandingCard';
import { getDefaultRace, getRaceEndDate } from '../utils/raceDates';

export default function LeagueDetailPage() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { notify } = useNotification();
  const queryClient = useQueryClient();
  const tabsTop = useRef<HTMLDivElement>(null);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const isTablet = useMediaQuery(theme.breakpoints.down('md'));

  // ?tab=lineup&race=ID apre direttamente le formazioni di una gara (es. dalla card "La tua giornata")
  const [searchParams] = useSearchParams();
  const [selectedTab, setSelectedTab] = useState(() => (searchParams.get('tab') === 'lineup' ? 1 : 0));
  const [selectedRaceId, setSelectedRaceId] = useState<string | null>(() => searchParams.get('race'));
  const currentYear = new Date().getFullYear();

  // Hook per real-time updates
  const { forceRefresh } = useRealTimeUpdates({
    enabled: true,
    endpoints: ['leagues', 'league-lineups'],
    pollingInterval: 30000
  });

  // Query dati lega
  const { data: leagueData, isLoading: loadingLeague } = useQuery({
    queryKey: queryKeys.leagues.detail(leagueId),
    queryFn: () => getLeagueDetails(leagueId!),
    enabled: !!leagueId
  });

  // Query mio team nella lega
  const { data: myTeamData } = useQuery({
    queryKey: queryKeys.teams.myInLeague(leagueId),
    queryFn: () => getMyTeamInLeague(leagueId!),
    enabled: !!leagueId
  });

  // Query per tutte le gare della stagione in corso della lega
  const leagueSeason: number = leagueData?.league?.currentSeason ?? currentYear;
  const { data: racesData } = useQuery({
    queryKey: queryKeys.races.all(leagueSeason),
    queryFn: () => getAllRaces(leagueSeason),
    enabled: !!leagueData,
  });

  // Query lineup per gara selezionata (per visualizzazione)
  const { data: lineupsData, isLoading: loadingLineups } = useQuery({
    queryKey: queryKeys.leagues.lineups(leagueId, selectedRaceId),
    queryFn: () => getLeagueRaceLineups(leagueId!, selectedRaceId!),
    enabled: !!leagueId && !!selectedRaceId
  });

  const allRaces = racesData?.races || [];
  // La gara resta quella del weekend in corso fino alla fine del weekend, poi si passa alla successiva
  const nextRace = allRaces.find((r: any) => !isPast(getRaceEndDate(r)));
  const myTeam = myTeamData?.team;
  const { deadline, isLocked, shortLabel, countdownLabel } = useLineupDeadline(nextRace);
  const settings = useLeagueSettings(leagueId, leagueData);

  const { data: nextRaceLineupData } = useQuery({
    queryKey: queryKeys.lineups.detail(myTeam?.id, nextRace?.id),
    queryFn: () => getLineup(myTeam!.id, nextRace!.id),
    enabled: !!myTeam && !!nextRace,
  });

  // Seleziona automaticamente la gara più recente o la prossima
  useEffect(() => {
    if (selectedRaceId) return;
    const race = getDefaultRace(racesData?.races ?? []);
    if (race) setSelectedRaceId(race.id);
  }, [racesData, selectedRaceId]);

  if (loadingLeague) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight={400}>
        <CircularProgress />
      </Box>
    );
  }

  const league = leagueData?.league;
  if (!league) {
    return <Alert severity="error">Lega non trovata</Alert>;
  }

  const standings: LeagueStanding[] = league.standings || [];
  const myPosition = standings.findIndex((s) => s.userId === user?.id) + 1;
  const userHasTeam = !!myTeam;
  const teamCount = league.teams?.length ?? league.currentTeams ?? 0;

  const handleCreateTeam = () => {
    navigate(`/leagues/${leagueId}/create-team`);
  };

  const handleManageLineup = () => {
    if (myTeam && nextRace) {
      navigate(`/teams/${myTeam.id}/lineup/${nextRace.id}`);
    }
  };

  const handleShareCode = () => {
    navigator.clipboard.writeText(league.code);
    notify('Codice lega copiato negli appunti!', 'success');
  };

  const handleRefresh = () => {
    // Cambiano solo con una nuova giornata: non seguono l'aggiornamento automatico ogni 30 secondi
    queryClient.invalidateQueries({ queryKey: queryKeys.leagues.statsRoot });
    forceRefresh();
  };

  const handleOpenRace = (raceId: string) => {
    setSelectedRaceId(raceId);
    setSelectedTab(1);
    tabsTop.current?.scrollIntoView();
  };

  return (
    <Box sx={{ pb: isMobile ? 2 : 0 }}>
      <LeagueHeader
        league={league}
        myTeam={myTeam}
        teamCount={teamCount}
        isMobile={isMobile}
        onShareCode={handleShareCode}
        onRefresh={handleRefresh}
      />

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile
            label="Posizione"
            value={userHasTeam && myPosition > 0 ? `#${myPosition}` : '-'}
            helper={userHasTeam ? `${myTeam.totalPoints || 0} punti` : 'crea un team'}
            icon={<EmojiEvents />}
            tone="warning"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile
            label="Team"
            value={`${teamCount}/${league.maxTeams}`}
            helper={league.teamsLocked ? 'mercato chiuso' : 'posti lega'}
            icon={<Groups />}
            tone={league.teamsLocked ? 'error' : 'primary'}
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile
            label="Budget"
            value={league.budget}
            helper="crediti iniziali"
            icon={<SportsMotorsports />}
            tone="secondary"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <MetricTile
            label="Deadline"
            value={shortLabel}
            helper={nextRace ? (isLocked ? 'gara in corso' : 'prossima gara') : 'nessuna gara'}
            icon={<Timer />}
            tone={isLocked ? 'error' : 'success'}
          />
        </Grid>
      </Grid>

      {nextRace && deadline && (
        <NextRaceCard
          race={nextRace}
          deadline={deadline}
          isLocked={isLocked}
          countdownLabel={countdownLabel}
          hasTeam={userHasTeam}
          hasLineup={!!nextRaceLineupData?.lineup?.lineupRiders?.length}
          isMobile={isMobile}
          onManageLineup={handleManageLineup}
          onCreateTeam={handleCreateTeam}
        />
      )}

      {/* Alert per utente senza team */}
      {!userHasTeam && !nextRace && (
        <Alert
          severity="warning"
          action={
            <Button
              color="inherit"
              size="small"
              onClick={handleCreateTeam}
            >
              Crea Team
            </Button>
          }
          sx={{ mb: 2 }}
        >
          Non hai ancora un team in questa lega!
        </Alert>
      )}

      {/* La barra delle schede resta attaccata in alto: per tornare all'inizio serve un punto fermo */}
      <Box ref={tabsTop} sx={{ scrollMarginTop: 76 }} />
      <LeagueTabs value={selectedTab} onChange={setSelectedTab} isAdmin={league.isAdmin} isMobile={isMobile} />

      <LeagueTabPanel value={selectedTab} index={0}>
        <LeagueStandingsTab
          leagueId={leagueId!}
          season={leagueSeason}
          standings={standings}
          userId={user?.id}
          isMobile={isMobile}
          isTablet={isTablet}
        />
      </LeagueTabPanel>

      <LeagueTabPanel value={selectedTab} index={1}>
        <LeagueLineupsTab
          races={allRaces}
          selectedRaceId={selectedRaceId}
          onSelectRace={setSelectedRaceId}
          lineupsData={lineupsData}
          isLoading={loadingLineups}
          isMobile={isMobile}
        />
      </LeagueTabPanel>

      <LeagueTabPanel value={selectedTab} index={2}>
        <LeagueStatsTab leagueId={leagueId!} userId={user?.id} onOpenRace={handleOpenRace} />
      </LeagueTabPanel>

      {league.isAdmin && (
        <LeagueTabPanel value={selectedTab} index={3}>
          <LeagueAdminTab
            leagueId={leagueId!}
            league={league}
            season={leagueSeason}
            settings={settings}
            isMobile={isMobile}
            onShareCode={handleShareCode}
          />
        </LeagueTabPanel>
      )}
    </Box>
  );
}
