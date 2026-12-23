import { Avatar, Box, Card, CardContent, Chip, Collapse, Divider, Grid, Stack, Typography } from '@mui/material';
import { EmojiEvents, KeyboardArrowDown, KeyboardArrowUp } from '@mui/icons-material';
import { FastestLapMark } from './FastestLapMark';
import { podiumColor, resultPositionLabel, resultTimeText, type RaceResult } from '../../utils/raceResults';
import { isRaceOrSprint, type RaceSession } from '../../utils/raceSessions';

export function MobileResultCard({
  result,
  selectedSession,
  expanded,
  onToggle,
}: {
  result: RaceResult;
  selectedSession: RaceSession;
  expanded: boolean;
  onToggle: () => void;
}) {
  const isPodium = typeof result.position === 'number' && result.position <= 3;
  const isDNF = result.status !== 'FINISHED';
  const showPoints = isRaceOrSprint(selectedSession);

  return (
    <Card
      role="button"
      tabIndex={0}
      aria-expanded={expanded}
      onClick={onToggle}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onToggle();
        }
      }}
      sx={{
        borderLeft: isPodium ? 4 : 0,
        borderColor: isPodium ? podiumColor(result.position) : 'transparent',
        backgroundColor: isDNF ? 'rgba(255, 0, 0, 0.05)' : 'background.paper',
        cursor: 'pointer',
        outline: 'none',
        '&:focus-visible': {
          boxShadow: '0 0 0 2px rgba(230,0,35,0.7)',
        },
      }}
    >
      <CardContent sx={{ p: 1, '&:last-child': { pb: 1 } }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Box sx={{ width: 34, display: 'flex', alignItems: 'center', gap: 0.25 }}>
            {isPodium && <EmojiEvents sx={{ fontSize: 18, color: podiumColor(result.position) }} />}
            <Typography variant="body2" fontWeight={900} color={isDNF ? 'error.main' : 'text.primary'}>
              {resultPositionLabel(result)}
            </Typography>
          </Box>
          <Avatar sx={{ width: 26, height: 26, fontSize: '0.7rem', bgcolor: 'primary.main' }}>
            {result.rider.number}
          </Avatar>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Stack direction="row" spacing={0.5} alignItems="center" sx={{ minWidth: 0 }}>
              <Typography variant="body2" fontWeight={800} noWrap>
                {result.rider.name}
              </Typography>
              {showPoints && result.fastestLap && <FastestLapMark />}
            </Stack>
            <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', lineHeight: 1.2 }}>
              {result.rider.team} · {resultTimeText(result, showPoints)}
              {showPoints ? ` · ${result.totalLaps || '-'} giri` : ''}
            </Typography>
          </Box>
          <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexShrink: 0 }}>
            {showPoints && (
              <Chip
                label={`${result.points || 0} pt`}
                size="small"
                color={result.points ? 'primary' : 'default'}
                sx={{ height: 22, fontWeight: 800, '& .MuiChip-label': { px: 0.75 } }}
              />
            )}
            {expanded ? (
              <KeyboardArrowUp sx={{ fontSize: 20, color: 'text.secondary' }} />
            ) : (
              <KeyboardArrowDown sx={{ fontSize: 20, color: 'text.secondary' }} />
            )}
          </Stack>
        </Stack>
        {isDNF && (
          <Typography variant="caption" color="error.main" sx={{ pl: 5.5, display: 'block', lineHeight: 1.2 }}>
            {result.status}
          </Typography>
        )}

        <Collapse in={expanded} timeout="auto" unmountOnExit>
          <Divider sx={{ my: 1 }} />
          <Grid container spacing={1}>
            <Grid size={{ xs: 6 }}>
              <Typography variant="caption" color="text.secondary">Team</Typography>
              <Typography variant="body2" fontWeight={700} noWrap>{result.rider.team}</Typography>
            </Grid>
            <Grid size={{ xs: 6 }}>
              <Typography variant="caption" color="text.secondary">Stato</Typography>
              <Typography variant="body2" fontWeight={700} color={isDNF ? 'error.main' : 'text.primary'}>
                {result.status || 'FINISHED'}
              </Typography>
            </Grid>
            <Grid size={{ xs: 6 }}>
              <Typography variant="caption" color="text.secondary">
                {showPoints ? 'Tempo/Gap' : 'Giro veloce'}
              </Typography>
              <Typography variant="body2" fontWeight={700}>
                {resultTimeText(result, showPoints)}
              </Typography>
            </Grid>
            <Grid size={{ xs: 6 }}>
              <Typography variant="caption" color="text.secondary">
                {showPoints ? 'Giri' : 'Giro'}
              </Typography>
              <Typography variant="body2" fontWeight={700}>
                {showPoints ? (result.totalLaps || '-') : (result.bestLap?.number || '-')}
              </Typography>
            </Grid>
            {showPoints && (
              <Grid size={{ xs: 6 }}>
                <Typography variant="caption" color="text.secondary">Punti</Typography>
                <Typography variant="body2" fontWeight={900} color="primary.main">
                  {result.points || 0}
                </Typography>
              </Grid>
            )}
            {(showPoints ? result.averageSpeed : result.topSpeed) ? (
              <Grid size={{ xs: 6 }}>
                <Typography variant="caption" color="text.secondary">
                  {showPoints ? 'Velocità media' : 'Velocità massima'}
                </Typography>
                <Typography variant="body2" fontWeight={700}>
                  {(showPoints ? result.averageSpeed! : result.topSpeed!).toLocaleString('it-IT', { maximumFractionDigits: 1 })} km/h
                </Typography>
              </Grid>
            ) : null}
            <Grid size={{ xs: 6 }}>
              <Typography variant="caption" color="text.secondary">Numero</Typography>
              <Typography variant="body2" fontWeight={700}>
                #{result.rider.number}
              </Typography>
            </Grid>
          </Grid>
        </Collapse>
      </CardContent>
    </Card>
  );
}
