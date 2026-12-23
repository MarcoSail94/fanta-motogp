import { Box, Button, Chip, Grid, Paper, Stack, Typography } from '@mui/material';
import { Flag, Info, Timer } from '@mui/icons-material';
import { format } from 'date-fns';
import { it } from 'date-fns/locale';

interface NextRaceCardProps {
  race: { name: string };
  deadline: Date;
  isLocked: boolean;
  countdownLabel: string;
  hasTeam: boolean;
  hasLineup: boolean;
  isMobile: boolean;
  onManageLineup: () => void;
  onCreateTeam: () => void;
}

// Prossima gara: scadenza dello schieramento e cosa resta da fare
export function NextRaceCard({
  race, deadline, isLocked, countdownLabel, hasTeam, hasLineup, isMobile, onManageLineup, onCreateTeam
}: NextRaceCardProps) {
  const lineupMissing = hasTeam && !isLocked && !hasLineup;

  return (
    <Paper
      className="liquid-glass-strong"
      sx={{
        p: { xs: 2, md: 2.5 },
        mb: 2,
        borderRadius: 3,
        borderColor: isLocked ? 'error.main' : 'rgba(255,255,255,0.16)',
      }}
    >
      <Stack spacing={2}>
        <Stack direction="row" spacing={1.5} alignItems="flex-start" justifyContent="space-between">
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="overline" color={isLocked ? 'error.main' : 'text.secondary'} sx={{ fontWeight: 900, letterSpacing: 1.8 }}>
              {isLocked ? 'Gara in corso' : 'Prossimo evento'}
            </Typography>
            <Typography
              variant={isMobile ? 'h6' : 'h5'}
              sx={{
                fontWeight: 900,
                lineHeight: 1.12,
                textTransform: 'uppercase',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {race.name}
            </Typography>
          </Box>
          <Chip
            label={
              isLocked
                ? 'In corso'
                : hasLineup
                ? 'Lineup pronta'
                : hasTeam
                ? 'Da schierare'
                : 'Team mancante'
            }
            color={isLocked ? 'error' : hasLineup ? 'success' : hasTeam ? 'warning' : 'default'}
            size="small"
            sx={{ flexShrink: 0, fontWeight: 900 }}
          />
        </Stack>

        <Grid container spacing={1.25}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Box
              sx={{
                p: 1.5,
                borderRadius: 2,
                bgcolor: 'rgba(255,255,255,0.055)',
                border: '1px solid rgba(255,255,255,0.10)',
              }}
            >
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800 }}>
                Deadline schieramento
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5 }}>
                <Timer color={isLocked ? 'error' : 'primary'} fontSize="small" />
                <Typography variant="body2" fontWeight={800}>
                  {format(deadline, isMobile ? 'dd MMM HH:mm' : 'eeee dd MMMM HH:mm', { locale: it })}
                </Typography>
              </Stack>
            </Box>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Box
              sx={{
                p: 1.5,
                borderRadius: 2,
                bgcolor: isLocked ? 'rgba(255,51,51,0.12)' : 'rgba(0,230,118,0.10)',
                border: '1px solid',
                borderColor: isLocked ? 'error.main' : 'success.main',
              }}
            >
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800 }}>
                Stato deadline
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5 }}>
                {isLocked ? <Flag color="error" fontSize="small" /> : <Timer color="success" fontSize="small" />}
                <Typography variant="body2" fontWeight={900} color={isLocked ? 'error.main' : 'success.main'}>
                  {isLocked ? 'Gara in corso' : countdownLabel}
                </Typography>
              </Stack>
            </Box>
          </Grid>
        </Grid>

        {lineupMissing && (
          <Box
            sx={{
              p: 1.25,
              borderRadius: 2,
              bgcolor: 'rgba(41,121,255,0.12)',
              border: '1px solid rgba(41,121,255,0.28)',
              display: 'flex',
              gap: 1,
              alignItems: 'flex-start',
            }}
          >
            <Info color="info" fontSize="small" />
            <Typography variant="body2" color="info.light">
              Lineup non ancora impostata per questa gara.
            </Typography>
          </Box>
        )}

        {!isLocked && (
          <Button
            variant="contained"
            onClick={hasTeam ? onManageLineup : onCreateTeam}
            fullWidth={isMobile}
            size={isMobile ? 'medium' : 'large'}
          >
            {hasTeam
              ? hasLineup
                ? 'Aggiorna schieramento'
                : 'Schiera'
              : 'Crea team'}
          </Button>
        )}
      </Stack>
    </Paper>
  );
}
