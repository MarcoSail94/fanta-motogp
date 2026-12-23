import { Box, Button, Chip, Grid, Paper, Stack, Typography } from '@mui/material';
import { Block, CalendarToday, LocationOn, Speed, Sync } from '@mui/icons-material';
import { differenceInCalendarDays, format, isAfter, isBefore } from 'date-fns';
import { it } from 'date-fns/locale';
import { getRaceCancellationNotice } from '../../utils/raceCancellation';
import { getGpDate, getSprintDate } from '../../utils/raceDates';

function getWeekendStatus(race: any) {
  const now = new Date();
  const startDate = new Date(race.startDate);
  const endDate = new Date(race.endDate);

  if (isAfter(now, endDate)) return { label: 'Conclusa', color: 'default' as const };
  if (isAfter(now, startDate) && isBefore(now, endDate)) return { label: 'Weekend live', color: 'error' as const };

  const days = differenceInCalendarDays(startDate, now);
  if (days === 0) return { label: 'Oggi', color: 'warning' as const };
  if (days === 1) return { label: 'Domani', color: 'warning' as const };
  return { label: `${Math.max(0, days)} giorni`, color: 'success' as const };
}

interface RaceHeaderProps {
  race: any;
  isMobile: boolean;
  // Presente solo per chi può far riscaricare i risultati
  onRefresh?: () => void;
}

export function RaceHeader({ race, isMobile, onRefresh }: RaceHeaderProps) {
  const gpDate = getGpDate(race);
  const sprintDate = getSprintDate(race);
  const weekendStatus = getWeekendStatus(race);
  const cancellationNotice = getRaceCancellationNotice(race);

  return (
    <Paper
      sx={{
        p: { xs: 2, md: 3 },
        mb: 2,
        overflow: 'hidden',
        position: 'relative',
        border: '1px solid rgba(230,0,35,0.28)',
        background: `
          linear-gradient(135deg, rgba(230,0,35,0.50), rgba(15,15,19,0.98) 58%),
          radial-gradient(circle at 90% 8%, rgba(255,107,0,0.24), transparent 28%)
        `,
      }}
    >
      {race.trackLayoutUrl && (
        <Box
          sx={{
            position: 'absolute',
            right: { xs: -70, md: 16 },
            top: { xs: 16, md: -6 },
            width: { xs: 220, md: 320 },
            height: { xs: 180, md: 250 },
            backgroundImage: `url(${race.trackLayoutUrl})`,
            backgroundRepeat: 'no-repeat',
            backgroundPosition: 'center',
            backgroundSize: 'contain',
            opacity: 0.1,
          }}
        />
      )}

      <Grid container spacing={2} alignItems="center" sx={{ position: 'relative' }}>
        <Grid size={{ xs: 12, md: 8 }}>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
            <Chip label={`Round ${race.round}`} color="secondary" size="small" />
            <Chip label={weekendStatus.label} color={weekendStatus.color} size="small" />
            {cancellationNotice && (
              <Chip icon={<Block />} label={cancellationNotice.shortLabel} color={cancellationNotice.severity} size="small" />
            )}
          </Stack>
          <Typography
            variant={isMobile ? 'h4' : 'h3'}
            sx={{ fontWeight: 900, textTransform: 'uppercase', lineHeight: 1.02 }}
          >
            {race.name}
          </Typography>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
            <LocationOn fontSize="small" color="primary" />
            <Typography color="text.secondary">
              {race.circuit}, {race.country}
            </Typography>
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 4 }}>
          <Stack
            direction={{ xs: 'row', md: 'column' }}
            spacing={1}
            flexWrap="wrap"
            useFlexGap
            justifyContent={{ xs: 'flex-start', md: 'flex-end' }}
            alignItems={{ xs: 'flex-start', md: 'flex-end' }}
          >
            <Chip
              icon={<CalendarToday />}
              label={format(gpDate, 'dd MMMM yyyy', { locale: it })}
              sx={{ bgcolor: 'rgba(255,255,255,0.14)', color: 'white' }}
            />
            {sprintDate && (
              <Chip
                icon={<Speed />}
                label={`Sprint ${format(sprintDate, 'dd MMM', { locale: it })}`}
                sx={{ bgcolor: 'rgba(255,255,255,0.14)', color: 'white' }}
              />
            )}
            {onRefresh && (
              <Button
                variant="contained"
                color="secondary"
                size="small"
                startIcon={<Sync />}
                onClick={onRefresh}
                sx={{ flexShrink: 0 }}
              >
                Refresh dati
              </Button>
            )}
          </Stack>
        </Grid>
      </Grid>
    </Paper>
  );
}
