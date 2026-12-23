import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getRiderById, getRiderStats } from '../services/api';
import { queryKeys } from '../services/queryKeys';
import {
  Alert,
  Avatar,
  Box,
  Chip,
  CircularProgress,
  Grid,
  Link,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { EmojiEvents, Flag, Groups, Insights, SportsMotorsports, Timer, TrendingUp } from '@mui/icons-material';
import { MetricTile } from '../components/ui/MetricTile';
import { categoryLabel } from '../utils/categories';
import { RiderSeasonChart, STATUS_LABELS, type SeasonRound } from '../components/rider/RiderSeasonChart';
import { shortRaceName } from '../utils/raceNames';
import { riderPhoto } from '../utils/riderPhoto';

interface SeasonStats {
  races: number;
  wins: number;
  podiums: number;
  top10: number;
  dnf: number;
  sprints: number;
  sprintWins: number;
  sprintPodiums: number;
  points: number;
  avgFinish: number | null;
  bestFinish: number | null;
  poles: number;
  frontRows: number;
  fastestLaps?: number;
  avgQualifying: number | null;
  avgPositionsGained: number | null;
}

interface RiderStatsResponse {
  seasons: number[];
  season: number | null;
  category?: string;
  team?: string | null;
  stats: SeasonStats | null;
  standing: { position: number; of: number } | null;
  rounds: SeasonRound[];
  teammate: null | {
    riderId: string;
    name: string;
    points: number;
    racesTogether: number;
    raceAhead: number;
    raceBehind: number;
    qualifyingAhead: number;
    qualifyingBehind: number;
  };
  fanta: null | { picks: number; exact: number; withinTwo: number; avgError: number | null; totalLineups: number };
  history: Array<{
    season: number;
    category: string;
    team: string | null;
    points: number;
    wins: number;
    podiums: number;
    races: number;
    standing: { position: number; of: number } | null;
  }>;
}

const categoryColors: Record<string, string> = {
  MOTOGP: '#E60023',
  MOTO2: '#FF6B00',
  MOTO3: '#2979FF',
};

const decimal = (value: number | null, digits = 1) =>
  value === null ? '–' : value.toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: digits });

const signed = (value: number | null) =>
  value === null ? '–' : `${value > 0 ? '+' : value < 0 ? '−' : ''}${decimal(Math.abs(value))}`;

const shortStatus = (position: number | null, status: string | null) => {
  if (position !== null) return `${position}°`;
  if (status === 'DNF') return 'Rit.';
  if (status === 'DNS') return 'N.P.';
  if (status === 'DSQ') return 'Sq.';
  return '–';
};

function Card({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Paper className="liquid-glass" sx={{ p: { xs: 2, sm: 2.5 }, height: '100%' }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
        {icon}
        <Typography variant="h6" fontWeight={900}>{title}</Typography>
      </Stack>
      {children}
    </Paper>
  );
}

function Fact({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <Box>
      <Typography variant="h5" fontWeight={900} lineHeight={1.1}>{value}</Typography>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
    </Box>
  );
}

export default function RiderDetailPage() {
  const { riderId } = useParams<{ riderId: string }>();
  const [season, setSeason] = useState<number | null>(null);
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down('sm'));

  const { data: riderData, isLoading, error } = useQuery({
    queryKey: queryKeys.riders.detail(riderId),
    queryFn: () => getRiderById(riderId!),
    enabled: !!riderId,
  });

  const { data: statsData, isLoading: loadingStats, isFetching: fetchingStats } = useQuery<RiderStatsResponse>({
    queryKey: queryKeys.riders.stats(riderId, season),
    queryFn: () => getRiderStats(riderId!, season ?? undefined),
    enabled: !!riderId,
    // Cambiando stagione resta la vista precedente, attenuata, finché arrivano i dati nuovi
    placeholderData: keepPreviousData,
  });

  if (isLoading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight={400}>
        <CircularProgress />
      </Box>
    );
  }

  if (error) {
    return <Alert severity="error">Errore nel caricamento del pilota.</Alert>;
  }

  const rider = riderData?.rider;

  if (!rider) {
    return <Alert severity="info">Pilota non trovato.</Alert>;
  }

  const accent = categoryColors[rider.category] || '#E60023';
  const riderInitials = rider.name
    .split(' ')
    .map((part: string) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const stats = statsData?.stats ?? null;
  const shownSeason = statsData?.season ?? null;
  const hasSprint = !!stats && stats.sprints > 0;
  const fanta = statsData?.fanta ?? null;
  const teammate = statsData?.teammate ?? null;

  return (
    <Box>
      <Paper
        className="liquid-glass-strong"
        sx={{
          p: { xs: 2, md: 3 },
          mb: 2.5,
          overflow: 'hidden',
          position: 'relative',
          border: `1px solid ${accent}66`,
          backgroundImage: `
            linear-gradient(135deg, ${accent}33, rgba(18,18,25,0.88) 50%, rgba(255,255,255,0.04)),
            radial-gradient(circle at 92% 0%, ${accent}30, transparent 30%)
          `,
        }}
      >
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2.5} alignItems={{ xs: 'flex-start', sm: 'center' }}>
          <Avatar
            src={rider.photoUrl ? riderPhoto(rider.photoUrl) : undefined}
            sx={{
              width: { xs: 88, sm: 118 },
              height: { xs: 88, sm: 118 },
              bgcolor: accent,
              fontSize: { xs: 28, sm: 36 },
              fontWeight: 900,
              border: '1px solid rgba(255,255,255,0.24)',
              boxShadow: `0 18px 44px ${accent}33`,
              // La foto è a figura intera: nel cerchio si inquadra il viso
              '& .MuiAvatar-img': { objectPosition: 'top', transform: 'scale(2.2)', transformOrigin: 'top' },
            }}
          >
            {riderInitials}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
              <Chip label={categoryLabel(rider.category)} size="small" sx={{ bgcolor: `${accent}33`, color: 'white' }} />
              <Chip label={rider.riderType} size="small" variant="outlined" />
              <Chip label={`${rider.value} crediti`} size="small" variant="outlined" />
              {rider.nationality && <Chip label={rider.nationality} size="small" variant="outlined" />}
            </Stack>
            <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 900, letterSpacing: 1.8 }}>
              Scheda pilota
            </Typography>
            <Typography variant="h3" sx={{ fontWeight: 900, lineHeight: 1.02, fontSize: { xs: '2rem', sm: '3rem' } }}>
              #{rider.number} {rider.name}
            </Typography>
            <Typography variant="h6" color="text.secondary" sx={{ mt: 0.75 }}>
              {rider.team}
            </Typography>
          </Box>
        </Stack>
      </Paper>

      {loadingStats ? (
        <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>
      ) : !stats || shownSeason === null ? (
        <Paper className="liquid-glass" sx={{ p: 3, textAlign: 'center' }}>
          <SportsMotorsports sx={{ fontSize: 52, color: 'text.secondary' }} />
          <Typography variant="h6" fontWeight={900} sx={{ mt: 1 }}>Ancora nessun risultato</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.75 }}>
            Le statistiche compaiono dal primo GP corso dal pilota.
          </Typography>
        </Paper>
      ) : (
        <Box sx={{ opacity: fetchingStats ? 0.55 : 1, transition: 'opacity 0.2s ease' }}>
          {/* Filtro stagione: in alto, vale per tutto quello che segue */}
          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
            {(statsData?.seasons.length ?? 0) > 1 && (
              <ToggleButtonGroup
                exclusive
                size="small"
                value={shownSeason}
                onChange={(_, value) => value !== null && setSeason(value)}
                aria-label="Stagione"
              >
                {statsData!.seasons.map(year => (
                  <ToggleButton key={year} value={year} sx={{ px: 2, fontWeight: 800 }}>{year}</ToggleButton>
                ))}
              </ToggleButtonGroup>
            )}
            <Typography variant="body2" color="text.secondary">
              Stagione {shownSeason} in {categoryLabel(statsData!.category ?? rider.category)}
              {statsData?.team ? ` con ${statsData.team}` : ''}
            </Typography>
          </Stack>

          <Grid container spacing={2} sx={{ mb: 2.5 }}>
            <Grid size={{ xs: 6, md: 4 }}>
              <MetricTile
                label="Mondiale"
                value={statsData?.standing ? `${statsData.standing.position}°` : '–'}
                helper={`${stats.points} punti`}
                icon={<EmojiEvents />}
                tone="warning"
              />
            </Grid>
            <Grid size={{ xs: 6, md: 4 }}>
              <MetricTile
                label="Vittorie"
                value={stats.wins}
                helper={`${stats.podiums} podi in ${stats.races} gare`}
                icon={<Flag />}
                tone="primary"
              />
            </Grid>
            <Grid size={{ xs: 6, md: 4 }}>
              {hasSprint ? (
                <MetricTile
                  label="Sprint"
                  value={stats.sprintWins}
                  helper={`vittorie · ${stats.sprintPodiums} podi`}
                  icon={<SportsMotorsports />}
                  tone="secondary"
                />
              ) : (
                <MetricTile
                  label="Top 10"
                  value={stats.top10}
                  helper={`su ${stats.races} gare`}
                  icon={<SportsMotorsports />}
                  tone="secondary"
                />
              )}
            </Grid>
            <Grid size={{ xs: 6, md: 4 }}>
              <MetricTile
                label="Pole"
                value={stats.poles}
                helper={`${stats.frontRows} in prima fila${stats.fastestLaps ? ` · ${stats.fastestLaps} ${stats.fastestLaps === 1 ? 'giro veloce' : 'giri veloci'}` : ''}`}
                icon={<Timer />}
                tone="info"
              />
            </Grid>
            <Grid size={{ xs: 6, md: 4 }}>
              <MetricTile
                label="Media arrivo"
                value={stats.avgFinish === null ? '–' : `${decimal(stats.avgFinish)}°`}
                helper={`${stats.dnf} ${stats.dnf === 1 ? 'ritiro' : 'ritiri'}`}
                icon={<Insights />}
                tone="success"
              />
            </Grid>
            <Grid size={{ xs: 6, md: 4 }}>
              <MetricTile
                label="Rimonta media"
                value={signed(stats.avgPositionsGained)}
                helper="dalla griglia"
                icon={<TrendingUp />}
                tone="error"
              />
            </Grid>
          </Grid>

          <Box sx={{ mb: 2.5 }}>
            <Card title={`Andamento ${shownSeason}`} icon={<Insights color="primary" />}>
              <RiderSeasonChart rounds={statsData!.rounds} season={shownSeason} />
            </Card>
          </Box>

          <Grid container spacing={2.5} sx={{ mb: 2.5 }}>
            <Grid size={{ xs: 12, md: 6 }}>
              <Card title="Compagno di squadra" icon={<Groups color="primary" />}>
                {teammate ? (
                  <Stack spacing={2}>
                    <Typography>
                      <Link component={RouterLink} to={`/riders/${teammate.riderId}`} fontWeight={900}>
                        {teammate.name}
                      </Link>
                      <Typography component="span" variant="body2" color="text.secondary">
                        {' '}· {teammate.racesTogether} GP insieme
                      </Typography>
                    </Typography>
                    <Stack direction="row" spacing={3} flexWrap="wrap" useFlexGap>
                      <Fact value={`${teammate.raceAhead}–${teammate.raceBehind}`} label="davanti in gara" />
                      <Fact value={`${teammate.qualifyingAhead}–${teammate.qualifyingBehind}`} label="davanti in qualifica" />
                      <Fact value={`${stats.points}–${teammate.points}`} label="punti mondiale" />
                    </Stack>
                  </Stack>
                ) : (
                  <Typography color="text.secondary">Nessun compagno di squadra con GP in comune in questa stagione.</Typography>
                )}
              </Card>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <Card title="Nel Fanta" icon={<EmojiEvents color="warning" />}>
                {fanta && fanta.totalLineups > 0 ? (
                  <Stack spacing={2}>
                    <Typography variant="body2" color="text.secondary">
                      Formazioni di tutte le leghe, escluse quelle ripetute in automatico.
                    </Typography>
                    <Stack direction="row" spacing={3} flexWrap="wrap" useFlexGap>
                      <Fact
                        value={fanta.picks}
                        label={`volte schierato (${decimal((fanta.picks / fanta.totalLineups) * 100, 0)}% delle formazioni)`}
                      />
                      <Fact value={fanta.avgError === null ? '–' : `±${decimal(fanta.avgError)}`} label="errore medio del pronostico" />
                      <Fact value={fanta.exact} label="pronostici esatti" />
                    </Stack>
                  </Stack>
                ) : (
                  <Typography color="text.secondary">Nessuna formazione del Fanta in questa stagione.</Typography>
                )}
              </Card>
            </Grid>
          </Grid>

          {/* Tabella dei risultati: è anche la versione accessibile del grafico */}
          <Box sx={{ mb: 2.5 }}>
            <Card title="GP per GP" icon={<Flag color="primary" />}>
              <TableContainer>
                <Table size="small" aria-label={`Risultati GP per GP ${shownSeason}`}>
                  <TableHead>
                    <TableRow>
                      <TableCell>R</TableCell>
                      <TableCell>GP</TableCell>
                      <TableCell align="right">{compact ? 'Q' : 'Qualifica'}</TableCell>
                      {hasSprint && <TableCell align="right">{compact ? 'Spr' : 'Sprint'}</TableCell>}
                      <TableCell align="right">Gara</TableCell>
                      <TableCell align="right">{compact ? 'Pt' : 'Punti'}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {statsData!.rounds.map(row => (
                      <TableRow key={row.raceId} hover>
                        <TableCell sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}>{row.round}</TableCell>
                        <TableCell>
                          <Link
                            component={RouterLink}
                            to={`/races/${row.raceId}`}
                            color="inherit"
                            underline="hover"
                            title={row.name}
                          >
                            {shortRaceName(row.name)}
                          </Link>
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{shortStatus(row.qualifying, null)}</TableCell>
                        {hasSprint && (
                          <TableCell
                            align="right"
                            title={row.sprintStatus ? STATUS_LABELS[row.sprintStatus] : undefined}
                            sx={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {shortStatus(row.sprint, row.sprintStatus)}
                          </TableCell>
                        )}
                        <TableCell
                          align="right"
                          title={row.raceStatus ? STATUS_LABELS[row.raceStatus] : undefined}
                          sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}
                        >
                          {shortStatus(row.race, row.raceStatus)}
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{row.points}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                Rit. ritirato · N.P. non partito · Sq. squalificato. Punti del mondiale, Sprint compresa.
              </Typography>
            </Card>
          </Box>

          {(statsData?.history.length ?? 0) > 0 && (
            <Card title="Stagioni" icon={<EmojiEvents color="warning" />}>
              <TableContainer>
                <Table size="small" aria-label="Riepilogo delle stagioni">
                  <TableHead>
                    <TableRow>
                      <TableCell>Stagione</TableCell>
                      <TableCell>Categoria</TableCell>
                      <TableCell>Team</TableCell>
                      <TableCell align="right">Mondiale</TableCell>
                      <TableCell align="right">Punti</TableCell>
                      <TableCell align="right">Vittorie</TableCell>
                      <TableCell align="right">Podi</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {statsData!.history.map(entry => (
                      <TableRow
                        key={entry.season}
                        hover
                        selected={entry.season === shownSeason}
                        onClick={() => setSeason(entry.season)}
                        sx={{ cursor: 'pointer' }}
                      >
                        <TableCell sx={{ fontWeight: 800 }}>{entry.season}</TableCell>
                        <TableCell>{categoryLabel(entry.category)}</TableCell>
                        <TableCell>{entry.team ?? '–'}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                          {entry.standing ? `${entry.standing.position}°` : '–'}
                        </TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{entry.points}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{entry.wins}</TableCell>
                        <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{entry.podiums}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Card>
          )}
        </Box>
      )}
    </Box>
  );
}
