// webapp/src/components/rider/RiderSeasonChart.tsx
// Andamento di un pilota nella stagione, GP per GP, in pannelli con la stessa scala:
// - Gara: posizione d'arrivo (linea e punti) e posizione di partenza (anello), così si
//   vedono rimonte e cadute; dove partenza e arrivo coincidono l'anello circonda il punto.
// - Sprint (solo se il pilota ne ha corse): posizione d'arrivo.
// Colori: slot 1 e 2 della palette categoriale (variante scura) e un passo più chiaro del blu
// per la partenza, validati sullo sfondo delle card (#1a1a23).
import { Box, Stack, Typography } from '@mui/material';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';
import { shortRaceName } from '../../utils/raceNames';

export interface SeasonRound {
  round: number;
  raceId: string;
  name: string;
  qualifying: number | null;
  sprint: number | null;
  sprintStatus: string | null;
  race: number | null;
  raceStatus: string | null;
  points: number;
}

const SURFACE = '#1a1a23';
const TEXT_PRIMARY = '#EDEDED';
const TEXT_SECONDARY = '#A0A0A0';
const GRID = 'rgba(255,255,255,0.08)';
const RACE_COLOR = '#338ced';
const GRID_RING_COLOR = '#84b9f3';
const SPRINT_COLOR = '#e76624';

export const STATUS_LABELS: Record<string, string> = {
  DNF: 'Ritirato',
  DNS: 'Non partito',
  DSQ: 'Squalificato',
};

const positionText = (position: number | null, status: string | null) =>
  position !== null ? `${position}°` : status && STATUS_LABELS[status] ? STATUS_LABELS[status] : 'Non ha corso';

function Key({ color, ring = false }: { color: string; ring?: boolean }) {
  return ring ? (
    <Box component="span" sx={{ width: 12, height: 12, borderRadius: '50%', border: `2px solid ${color}`, flexShrink: 0 }} />
  ) : (
    <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', width: 16, flexShrink: 0, position: 'relative' }}>
      <Box component="span" sx={{ width: 16, height: 2, borderRadius: 1, bgcolor: color }} />
      <Box component="span" sx={{ position: 'absolute', left: 4, width: 8, height: 8, borderRadius: '50%', bgcolor: color }} />
    </Box>
  );
}

type Panel = 'race' | 'sprint';

function PanelTooltip({ active, payload, panel }: TooltipProps<number, string> & { panel: Panel }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload as SeasonRound;
  const finish = panel === 'race' ? row.race : row.sprint;
  const status = panel === 'race' ? row.raceStatus : row.sprintStatus;
  const gained = panel === 'race' && row.race !== null && row.qualifying !== null ? row.qualifying - row.race : null;

  return (
    <Box sx={{ bgcolor: '#23232e', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 2, px: 1.5, py: 1, minWidth: 180 }}>
      <Typography variant="caption" sx={{ color: TEXT_SECONDARY, fontWeight: 700, display: 'block' }}>
        R{row.round} · {shortRaceName(row.name)}
      </Typography>
      <Stack spacing={0.5} sx={{ mt: 0.75 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Key color={panel === 'race' ? RACE_COLOR : SPRINT_COLOR} />
          <Typography variant="body2" sx={{ color: TEXT_PRIMARY, fontWeight: 800 }}>{positionText(finish, status)}</Typography>
          <Typography variant="caption" sx={{ color: TEXT_SECONDARY }}>{panel === 'race' ? 'arrivo in gara' : 'arrivo Sprint'}</Typography>
        </Stack>
        {panel === 'race' && (
          <Stack direction="row" spacing={1} alignItems="center">
            <Key color={GRID_RING_COLOR} ring />
            <Typography variant="body2" sx={{ color: TEXT_PRIMARY, fontWeight: 800 }}>
              {row.qualifying !== null ? `${row.qualifying}°` : '–'}
            </Typography>
            <Typography variant="caption" sx={{ color: TEXT_SECONDARY }}>
              in qualifica{gained !== null && gained !== 0 ? ` · ${gained > 0 ? '+' : '−'}${Math.abs(gained)} in gara` : ''}
            </Typography>
          </Stack>
        )}
      </Stack>
    </Box>
  );
}

function PositionPanel({
  rounds,
  panel,
  maxTick,
  height,
}: {
  rounds: SeasonRound[];
  panel: Panel;
  maxTick: number;
  height: number;
}) {
  const ticks = [1, ...Array.from({ length: maxTick / 5 }, (_, i) => (i + 1) * 5)];
  const color = panel === 'race' ? RACE_COLOR : SPRINT_COLOR;

  return (
    <Box sx={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rounds} margin={{ top: 10, right: 12, bottom: 4, left: -12 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis
            dataKey="round"
            tickFormatter={(round: number) => `R${round}`}
            tick={{ fill: TEXT_SECONDARY, fontSize: 11 }}
            tickLine={false}
            axisLine={{ stroke: GRID }}
            interval="preserveStartEnd"
            minTickGap={8}
          />
          <YAxis
            reversed
            domain={[1, maxTick]}
            ticks={ticks}
            allowDecimals={false}
            tickFormatter={(position: number) => `${position}°`}
            tick={{ fill: TEXT_SECONDARY, fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={44}
          />
          <Tooltip content={<PanelTooltip panel={panel} />} cursor={{ stroke: 'rgba(255,255,255,0.28)', strokeWidth: 1 }} />
          {panel === 'race' && (
            // Partenza: solo anelli, nessuna linea; disegnati sotto l'arrivo
            <Line
              dataKey="qualifying"
              stroke="none"
              dot={{ r: 7, fill: 'none', stroke: GRID_RING_COLOR, strokeWidth: 2 }}
              activeDot={false}
              isAnimationActive={false}
              legendType="none"
            />
          )}
          <Line
            type="linear"
            dataKey={panel}
            stroke={color}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            connectNulls={false}
            dot={{ r: 4, fill: color, stroke: SURFACE, strokeWidth: 2 }}
            activeDot={{ r: 6, fill: color, stroke: SURFACE, strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </Box>
  );
}

export function RiderSeasonChart({ rounds, season }: { rounds: SeasonRound[]; season: number }) {
  const hasSprint = rounds.some(row => row.sprint !== null || row.sprintStatus !== null);
  // Stessa scala per tutti i pannelli, così Gara e Sprint si confrontano a colpo d'occhio
  const worst = Math.max(
    10,
    ...rounds.flatMap(row => [row.race, row.qualifying, hasSprint ? row.sprint : null]).filter((p): p is number => p !== null)
  );
  const maxTick = Math.ceil(worst / 5) * 5;
  const raceFinishes = rounds.filter(row => row.race !== null).length;

  return (
    <Box>
      <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap alignItems="center" sx={{ mb: 1 }}>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Key color={RACE_COLOR} />
          <Typography variant="caption" sx={{ color: TEXT_SECONDARY, fontWeight: 700 }}>Arrivo</Typography>
        </Stack>
        <Stack direction="row" spacing={0.75} alignItems="center">
          <Key color={GRID_RING_COLOR} ring />
          <Typography variant="caption" sx={{ color: TEXT_SECONDARY, fontWeight: 700 }}>Partenza (qualifica)</Typography>
        </Stack>
        <Typography variant="caption" sx={{ color: TEXT_SECONDARY }}>
          In alto il 1° posto. Una linea interrotta è un ritiro o un GP non corso.
        </Typography>
      </Stack>

      <Box
        role="img"
        aria-label={`Posizioni GP per GP nella stagione ${season}: ${raceFinishes} gare concluse su ${rounds.length} GP. I valori sono nella tabella GP per GP.`}
      >
        <Typography variant="subtitle2" sx={{ color: TEXT_PRIMARY, fontWeight: 800, mb: 0.5 }}>Gara</Typography>
        <PositionPanel rounds={rounds} panel="race" maxTick={maxTick} height={hasSprint ? 240 : 280} />

        {hasSprint && (
          <>
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ mt: 2, mb: 0.5 }}>
              <Typography variant="subtitle2" sx={{ color: TEXT_PRIMARY, fontWeight: 800 }}>Sprint</Typography>
              <Key color={SPRINT_COLOR} />
            </Stack>
            <PositionPanel rounds={rounds} panel="sprint" maxTick={maxTick} height={200} />
          </>
        )}
      </Box>
    </Box>
  );
}
