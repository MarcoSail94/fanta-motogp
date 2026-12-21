// webapp/src/components/race/RaceStatsPanel.tsx
// Statistiche di un GP per una categoria: podio con distacchi, mondiale dopo il GP, rimonte e
// cadute, ritiri, Sprint e gara a confronto (MotoGP) e riepilogo del Fanta della giornata.
import type { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Box,
  Grid,
  Link,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import {
  ArrowDropDown,
  ArrowDropUp,
  EmojiEvents,
  Insights,
  Remove,
  SportsScore,
  Speed,
  Timer,
  TrendingUp,
  WarningAmber,
  WorkspacePremium,
} from '@mui/icons-material';
import { categoryLabel } from '../../utils/categories';

export interface CategoryRaceStats {
  starters: number;
  finishers: number;
  podium: Array<{
    position: number;
    riderId: string;
    name: string;
    number: number | null;
    team: string | null;
    grid: number | null;
    gapSeconds: number | null;
    lapsDown: number | null;
  }>;
  gainers: Array<{ riderId: string; name: string; grid: number; finish: number; gained: number }>;
  losers: Array<{ riderId: string; name: string; grid: number; finish: number; gained: number }>;
  retirements: Array<{ riderId: string; name: string; status: string; laps: number | null; raceLaps: number | null; grid: number | null }>;
  weekend: Array<{ riderId: string; name: string; sprint: number | null; race: number | null; points: number }>;
  standings: Array<{ position: number; previousPosition: number | null; riderId: string; name: string; points: number; gained: number }>;
  conditions?: {
    race: SessionReport | null;
    sprint: SessionReport | null;
    qualifying: SessionReport | null;
  };
}

export interface SessionReport {
  track: string | null;
  weather: string | null;
  airTemp: number | null;
  groundTemp: number | null;
  humidity: number | null;
  fastestLapRider: { id: string; name: string } | null;
  fastestLapTime: string | null;
  fastestLapNumber: number | null;
  fastestLapSpeed: number | null;
  fastestLapIsRecord: boolean;
  circuitRecordRider: string | null;
  circuitRecordTime: string | null;
  circuitRecordSpeed: number | null;
  circuitRecordYear: number | null;
}

const WEATHER_LABELS: Record<string, string> = {
  Clear: 'Sereno',
  Sunny: 'Soleggiato',
  'Partly-Cloudy': 'Parzialmente nuvoloso',
  Cloudy: 'Nuvoloso',
  Overcast: 'Coperto',
  Rain: 'Pioggia',
  'Light-Rain': 'Pioggia leggera',
  'Heavy-Rain': 'Pioggia forte',
  Showers: 'Rovesci',
};

const weatherText = (weather: string | null) => (weather ? WEATHER_LABELS[weather] ?? weather.replace(/-/g, ' ') : null);

const trackText = (track: string | null) =>
  track === 'Dry' ? 'pista asciutta' : track === 'Wet' ? 'pista bagnata' : track ? `pista ${track.toLowerCase()}` : null;

const conditionsLine = (report: SessionReport) =>
  [
    [weatherText(report.weather), trackText(report.track)].filter(Boolean).join(', '),
    report.airTemp !== null ? `aria ${report.airTemp}°` : null,
    report.groundTemp !== null ? `asfalto ${report.groundTemp}°` : null,
    report.humidity !== null ? `umidità ${report.humidity}%` : null,
  ]
    .filter(Boolean)
    .join(' · ');

const speedText = (speed: number | null) => (speed !== null ? `${speed.toLocaleString('it-IT', { maximumFractionDigits: 1 })} km/h` : null);

export interface FantaRound {
  lineups: number;
  chosenLineups: number;
  teams: number;
  avgScore: number | null;
  bestScore: number | null;
  exact: number;
  avgError: number | null;
  bestPick: RiderPick | null;
  worstPick: RiderPick | null;
}

interface RiderPick {
  rider: string;
  riderCategory: string;
  points: number;
  predicted: number | null;
  actual: number | string | null;
}

const MEDALS = ['#FFD700', '#C0C0C0', '#CD7F32'];

const decimal = (value: number, digits = 1) =>
  value.toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: digits });

const signedPoints = (value: number) => (value < 0 ? `−${Math.abs(value)}` : `${value}`);

const gapText = (entry: CategoryRaceStats['podium'][number]) => {
  if (entry.position === 1) return 'Vincitore';
  if (entry.lapsDown) return `+${entry.lapsDown} ${entry.lapsDown === 1 ? 'giro' : 'giri'}`;
  if (entry.gapSeconds !== null) return `+${entry.gapSeconds.toLocaleString('it-IT', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`;
  return '–';
};

const actualText = (actual: number | string | null) => {
  if (actual === null || actual === undefined) return 'non classificato';
  if (typeof actual === 'number') return `arrivato ${actual}°`;
  return actual === 'DNF' ? 'ritirato' : actual === 'DNS' ? 'non partito' : actual === 'DSQ' ? 'squalificato' : String(actual).toLowerCase();
};

// "7 formazioni in tutte le leghe: 2 scelte a mano, le altre ripetute in automatico."
const lineupsText = (lineups: number, chosen: number) => {
  const total = `${lineups} ${lineups === 1 ? 'formazione' : 'formazioni'} in tutte le leghe`;
  if (lineups === 0) return 'Nessuna formazione in questa giornata.';
  if (chosen === lineups) return `${total}, ${lineups === 1 ? 'scelta' : 'tutte scelte'} a mano.`;
  if (chosen === 0) return `${total}, ${lineups === 1 ? 'ripetuta' : 'tutte ripetute'} in automatico.`;
  return `${total}: ${chosen} ${chosen === 1 ? 'scelta' : 'scelte'} a mano, le altre ripetute in automatico.`;
};

function StatCard({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Paper sx={{ p: 2, height: '100%' }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
        {icon}
        <Typography fontWeight={900}>{title}</Typography>
      </Stack>
      {children}
    </Paper>
  );
}

function RiderLink({ riderId, name }: { riderId: string; name: string }) {
  return (
    <Link component={RouterLink} to={`/riders/${riderId}`} color="inherit" underline="hover" fontWeight={800}>
      {name}
    </Link>
  );
}

function PositionChange({ position, previous }: { position: number; previous: number | null }) {
  if (previous === null) {
    return <Typography variant="caption" color="text.secondary" sx={{ width: 34, textAlign: 'center' }}>nuovo</Typography>;
  }
  const change = previous - position;
  if (change === 0) {
    return (
      <Stack direction="row" alignItems="center" sx={{ width: 34, color: 'text.secondary' }} aria-label="posizione invariata">
        <Remove sx={{ fontSize: 16 }} />
      </Stack>
    );
  }
  const up = change > 0;
  return (
    <Stack
      direction="row"
      alignItems="center"
      sx={{ width: 34, color: up ? 'success.main' : 'error.main' }}
      aria-label={up ? `sale di ${change}` : `scende di ${-change}`}
    >
      {up ? <ArrowDropUp /> : <ArrowDropDown />}
      <Typography variant="caption" fontWeight={800} color="text.primary">{Math.abs(change)}</Typography>
    </Stack>
  );
}

function ConditionsCard({ conditions }: { conditions: NonNullable<CategoryRaceStats['conditions']> }) {
  const { race, sprint, qualifying } = conditions;
  if (!race && !sprint && !qualifying) return null;
  const record = race ?? qualifying ?? sprint;

  const blocks: Array<{ title: string; body: ReactNode }> = [];
  if (race) blocks.push({ title: 'Gara', body: <Typography variant="body2">{conditionsLine(race) || '–'}</Typography> });
  if (sprint) blocks.push({ title: 'Sprint', body: <Typography variant="body2">{conditionsLine(sprint) || '–'}</Typography> });
  if (race?.fastestLapTime) {
    blocks.push({
      title: 'Giro più veloce',
      body: (
        <Stack spacing={0.25}>
          {race.fastestLapRider ? <RiderLink riderId={race.fastestLapRider.id} name={race.fastestLapRider.name} /> : null}
          <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {race.fastestLapTime}
            {race.fastestLapNumber !== null ? ` al giro ${race.fastestLapNumber}` : ''}
            {race.fastestLapSpeed !== null ? ` · ${speedText(race.fastestLapSpeed)}` : ''}
          </Typography>
          {race.fastestLapIsRecord && (
            <Typography variant="caption" sx={{ color: '#b388ff', fontWeight: 800 }}>Nuovo record in gara</Typography>
          )}
        </Stack>
      ),
    });
  }
  if (qualifying?.fastestLapTime) {
    blocks.push({
      title: 'Pole',
      body: (
        <Stack spacing={0.25}>
          {qualifying.fastestLapRider ? <RiderLink riderId={qualifying.fastestLapRider.id} name={qualifying.fastestLapRider.name} /> : null}
          <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {qualifying.fastestLapTime}
            {qualifying.fastestLapSpeed !== null ? ` · ${speedText(qualifying.fastestLapSpeed)}` : ''}
          </Typography>
        </Stack>
      ),
    });
  }
  if (record?.circuitRecordTime) {
    blocks.push({
      title: 'Record della pista',
      body: (
        <Stack spacing={0.25}>
          <Typography variant="body2" fontWeight={800}>{record.circuitRecordRider ?? '–'}</Typography>
          <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
            {record.circuitRecordTime}{record.circuitRecordYear ? ` (${record.circuitRecordYear})` : ''}
          </Typography>
        </Stack>
      ),
    });
  }

  return (
    <StatCard title="Pista e tempi" icon={<Timer sx={{ color: '#b388ff' }} />}>
      <Grid container spacing={2}>
        {blocks.map(block => (
          <Grid key={block.title} size={{ xs: 12, sm: 6, md: blocks.length <= 4 ? 12 / blocks.length : 'grow' }}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800, display: 'block', mb: 0.25 }}>
              {block.title}
            </Typography>
            {block.body}
          </Grid>
        ))}
      </Grid>
    </StatCard>
  );
}

function Fact({ value, label }: { value: ReactNode; label: string }) {
  return (
    <Box>
      <Typography variant="h6" fontWeight={900} lineHeight={1.15}>{value}</Typography>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
    </Box>
  );
}

export function RaceStatsPanel({
  category,
  stats,
  fanta,
  cancelled,
}: {
  category: string;
  stats: CategoryRaceStats | null;
  fanta: FantaRound | null;
  cancelled: boolean;
}) {
  const hasFanta = !!fanta && fanta.teams > 0;

  return (
    <Stack spacing={2}>
      {!stats ? (
        <Paper sx={{ p: 3, textAlign: 'center' }}>
          {cancelled ? (
            <Stack direction="row" spacing={1} alignItems="center" justifyContent="center">
              <WarningAmber color="warning" />
              <Typography fontWeight={800} color="warning.main">Gara {categoryLabel(category)} annullata</Typography>
            </Stack>
          ) : (
            <Typography color="text.secondary">
              Le statistiche {categoryLabel(category)} compaiono dopo il caricamento dei risultati della gara.
            </Typography>
          )}
        </Paper>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary">
            {stats.starters} al via, {stats.finishers} al traguardo in {categoryLabel(category)}.
          </Typography>

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 6 }}>
              <StatCard title="Podio" icon={<WorkspacePremium sx={{ color: '#FFD700' }} />}>
                <Stack spacing={1.25}>
                  {stats.podium.map(entry => (
                    <Stack key={entry.riderId} direction="row" spacing={1.5} alignItems="center">
                      <Box
                        sx={{
                          width: 30, height: 30, borderRadius: '50%', flexShrink: 0,
                          display: 'grid', placeItems: 'center',
                          border: `2px solid ${MEDALS[entry.position - 1]}`,
                          fontWeight: 900, fontSize: 13,
                        }}
                      >
                        {entry.position}
                      </Box>
                      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                        <RiderLink riderId={entry.riderId} name={entry.name} />
                        <Typography variant="caption" color="text.secondary" display="block" noWrap>
                          {[entry.grid !== null ? `partito ${entry.grid}°` : null, entry.team].filter(Boolean).join(' · ')}
                        </Typography>
                      </Box>
                      <Typography fontWeight={800} sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        {gapText(entry)}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </StatCard>
            </Grid>

            <Grid size={{ xs: 12, md: 6 }}>
              <StatCard title="Mondiale dopo il GP" icon={<EmojiEvents color="warning" />}>
                <Stack spacing={0.75}>
                  {stats.standings.map(entry => (
                    <Stack key={entry.riderId} direction="row" spacing={1} alignItems="center">
                      <Typography fontWeight={900} sx={{ width: 26, fontVariantNumeric: 'tabular-nums' }}>{entry.position}°</Typography>
                      <PositionChange position={entry.position} previous={entry.previousPosition} />
                      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                        <RiderLink riderId={entry.riderId} name={entry.name} />
                      </Box>
                      <Typography fontWeight={800} sx={{ fontVariantNumeric: 'tabular-nums' }}>{entry.points}</Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ width: 34, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        +{entry.gained}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                  Punti di gare e Sprint; a destra quelli presi in questo GP.
                </Typography>
              </StatCard>
            </Grid>

            {stats.conditions && (stats.conditions.race || stats.conditions.sprint || stats.conditions.qualifying) && (
              <Grid size={{ xs: 12 }}>
                <ConditionsCard conditions={stats.conditions} />
              </Grid>
            )}

            <Grid size={{ xs: 12, md: 6 }}>
              <StatCard title="Rimonte e cadute" icon={<TrendingUp color="primary" />}>
                {stats.gainers.length === 0 && stats.losers.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">Mancano i dati della qualifica.</Typography>
                ) : (
                  <Stack spacing={0.75}>
                    {[...stats.gainers, ...stats.losers].map(move => (
                      <Stack key={move.riderId} direction="row" spacing={1} alignItems="center">
                        <Stack
                          direction="row"
                          alignItems="center"
                          sx={{ width: 44, color: move.gained > 0 ? 'success.main' : 'error.main' }}
                        >
                          {move.gained > 0 ? <ArrowDropUp /> : <ArrowDropDown />}
                          <Typography variant="body2" fontWeight={900} color="text.primary">{Math.abs(move.gained)}</Typography>
                        </Stack>
                        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                          <RiderLink riderId={move.riderId} name={move.name} />
                        </Box>
                        <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                          dal {move.grid}° al {move.finish}°
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </StatCard>
            </Grid>

            <Grid size={{ xs: 12, md: 6 }}>
              <StatCard title="Ritiri" icon={<WarningAmber color="warning" />}>
                {stats.retirements.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">Nessun ritiro: tutti al traguardo.</Typography>
                ) : (
                  <Stack spacing={0.75}>
                    {stats.retirements.map(entry => (
                      <Stack key={entry.riderId} direction="row" spacing={1} alignItems="center">
                        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                          <RiderLink riderId={entry.riderId} name={entry.name} />
                        </Box>
                        <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                          {entry.status === 'DNS'
                            ? 'non partito'
                            : entry.status === 'DSQ'
                            ? 'squalificato'
                            : entry.laps !== null && entry.raceLaps !== null
                            ? `${entry.laps} giri su ${entry.raceLaps}`
                            : 'ritirato'}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </StatCard>
            </Grid>

            {stats.weekend.length > 0 && (
              <Grid size={{ xs: 12, md: hasFanta ? 6 : 12 }}>
                <StatCard title="Sprint e gara" icon={<Speed color="secondary" />}>
                  <Table size="small" aria-label="Migliori del weekend per punti di Sprint e gara">
                    <TableHead>
                      <TableRow>
                        <TableCell>Pilota</TableCell>
                        <TableCell align="right">Sprint</TableCell>
                        <TableCell align="right">Gara</TableCell>
                        <TableCell align="right">Punti</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {stats.weekend.map(entry => (
                        <TableRow key={entry.riderId}>
                          <TableCell><RiderLink riderId={entry.riderId} name={entry.name} /></TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{entry.sprint !== null ? `${entry.sprint}°` : '–'}</TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{entry.race !== null ? `${entry.race}°` : '–'}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{entry.points}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                    I cinque che hanno preso più punti nel weekend.
                  </Typography>
                </StatCard>
              </Grid>
            )}

            {hasFanta && (
              <Grid size={{ xs: 12, md: stats.weekend.length > 0 ? 6 : 12 }}>
                <StatCard title="Nel Fanta" icon={<Insights color="primary" />}>
                  <Stack spacing={2}>
                    <Typography variant="body2" color="text.secondary">
                      {lineupsText(fanta!.lineups, fanta!.chosenLineups)} Vince chi fa meno punti.
                    </Typography>
                    <Stack direction="row" spacing={3} flexWrap="wrap" useFlexGap>
                      {fanta!.bestScore !== null && <Fact value={fanta!.bestScore} label="miglior punteggio" />}
                      {fanta!.avgScore !== null && <Fact value={decimal(fanta!.avgScore)} label="punteggio medio" />}
                      <Fact value={fanta!.exact} label="pronostici esatti" />
                      {fanta!.avgError !== null && <Fact value={`±${decimal(fanta!.avgError)}`} label="errore medio" />}
                    </Stack>
                    {(fanta!.bestPick || fanta!.worstPick) && (
                      <Stack spacing={0.75}>
                        {fanta!.bestPick && (
                          <Stack direction="row" spacing={1} alignItems="baseline">
                            <SportsScore sx={{ fontSize: 18, color: 'success.main', alignSelf: 'center' }} />
                            <Typography variant="body2">
                              <strong>Scelta migliore:</strong> {fanta!.bestPick.rider}, {signedPoints(fanta!.bestPick.points)} punti
                              {fanta!.bestPick.predicted !== null && ` (pronosticato ${fanta!.bestPick.predicted}°, ${actualText(fanta!.bestPick.actual)})`}
                            </Typography>
                          </Stack>
                        )}
                        {fanta!.worstPick && (
                          <Stack direction="row" spacing={1} alignItems="baseline">
                            <WarningAmber sx={{ fontSize: 18, color: 'error.main', alignSelf: 'center' }} />
                            <Typography variant="body2">
                              <strong>Scelta peggiore:</strong> {fanta!.worstPick.rider}, {signedPoints(fanta!.worstPick.points)} punti
                              {fanta!.worstPick.predicted !== null && ` (pronosticato ${fanta!.worstPick.predicted}°, ${actualText(fanta!.worstPick.actual)})`}
                            </Typography>
                          </Stack>
                        )}
                      </Stack>
                    )}
                  </Stack>
                </StatCard>
              </Grid>
            )}
          </Grid>
        </>
      )}
    </Stack>
  );
}
