import { Alert, Avatar, Box, Button, Card, CardContent, Chip, Stack, Tooltip, Typography } from '@mui/material';
import { BarChart, Block, Info } from '@mui/icons-material';

const lineupCategoryColors: Record<string, string> = {
  MOTOGP: '#E60023',
  MOTO2: '#FF6B00',
  MOTO3: '#2979FF',
};

const podiumColors = ['#FFD700', '#C0C0C0', '#CD7F32'];

export function toScoreValue(value: unknown) {
  if (value === null || value === undefined || value === '') return Number.POSITIVE_INFINITY;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : Number.POSITIVE_INFINITY;
}

function formatPositionValue(value: unknown) {
  if (value === null || value === undefined || value === '' || value === 'N/A') return '-';
  return typeof value === 'number' ? `${value}°` : String(value);
}

// Un pilota schierato: posizione prevista, arrivo e punti
function LineupRiderRow({ lineupRider: lr, riderScore, isMobile }: { lineupRider: any; riderScore: any; isMobile: boolean }) {
  const accent = lineupCategoryColors[lr.rider.category] || '#E60023';
  const actualLabel = formatPositionValue(riderScore?.actual);
  const predictedLabel = formatPositionValue(lr.predictedPosition);
  const isExcluded = Boolean(riderScore?.excluded);
  const points = riderScore?.points;
  const hasPoints = !isExcluded && points !== null && points !== undefined && points !== '-';

  return (
    <Box
      sx={{
        p: { xs: 1, sm: 1.25 },
        borderRadius: 2,
        border: '1px solid rgba(255,255,255,0.10)',
        bgcolor: 'rgba(255,255,255,0.045)',
        opacity: isExcluded ? 0.6 : 1,
      }}
    >
      <Stack direction="row" spacing={1.25} alignItems="center">
        <Avatar
          sx={{
            bgcolor: `${accent}33`,
            color: accent,
            width: isMobile ? 34 : 38,
            height: isMobile ? 34 : 38,
            fontSize: isMobile ? '0.75rem' : '0.875rem',
            fontWeight: 900,
            border: `1px solid ${accent}66`,
            flexShrink: 0,
          }}
        >
          {lr.rider.number}
        </Avatar>

        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant={isMobile ? "body2" : "body1"} fontWeight={900} noWrap>
            {lr.rider.name}
          </Typography>
          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 0.75 }}>
            <Chip size="small" label={`Prev ${predictedLabel}`} variant="outlined" />
            {isExcluded ? (
              <Chip size="small" icon={<Block />} label="Gara annullata" color="warning" variant="outlined" />
            ) : (
              <Chip
                size="small"
                label={`Arr ${actualLabel}`}
                color={actualLabel !== '-' ? 'success' : 'default'}
                variant={actualLabel !== '-' ? 'filled' : 'outlined'}
              />
            )}
          </Stack>
        </Box>

        <Box
          sx={{
            minWidth: { xs: 46, sm: 54 },
            px: 1,
            py: 0.75,
            borderRadius: 2,
            textAlign: 'center',
            color: hasPoints ? 'primary.main' : 'text.secondary',
            bgcolor: hasPoints ? 'rgba(230,0,35,0.14)' : 'rgba(255,255,255,0.045)',
            border: '1px solid',
            borderColor: hasPoints ? 'rgba(230,0,35,0.35)' : 'rgba(255,255,255,0.10)',
          }}
        >
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800 }}>
            pt
          </Typography>
          <Typography variant="subtitle2" fontWeight={900} lineHeight={1}>
            {hasPoints ? points : '-'}
          </Typography>
        </Box>
      </Stack>
    </Box>
  );
}

interface TeamLineupCardProps {
  teamLineup: any;
  // Posto in classifica di giornata, da 0
  index: number;
  isMobile: boolean;
  onShowScores: () => void;
}

export function TeamLineupCard({ teamLineup, index, isMobile, onShowScores }: TeamLineupCardProps) {
  const lineupRows = teamLineup.lineup || [];
  const hasTeamScore = toScoreValue(teamLineup.totalPoints) !== Number.POSITIVE_INFINITY;
  const rankColor = hasTeamScore && index < 3 ? podiumColors[index] : undefined;

  return (
    <Card
      sx={{
        height: '100%',
        borderColor: rankColor || 'rgba(255,255,255,0.08)',
        backgroundImage: rankColor
          ? `linear-gradient(135deg, ${rankColor}1F, rgba(26,26,35,0.82) 48%, rgba(255,255,255,0.035))`
          : undefined,
      }}
    >
      <CardContent sx={{ p: isMobile ? 1.5 : 2 }}>
        <Stack direction="row" justifyContent="space-between" spacing={1.5} alignItems="flex-start" sx={{ mb: 1.75 }}>
          <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
            <Box
              sx={{
                width: { xs: 42, sm: 48 },
                height: { xs: 42, sm: 48 },
                borderRadius: 2,
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                color: rankColor || 'primary.main',
                bgcolor: rankColor ? `${rankColor}22` : 'rgba(230,0,35,0.14)',
                border: '1px solid',
                borderColor: rankColor || 'rgba(230,0,35,0.32)',
              }}
            >
              <Typography variant="subtitle1" fontWeight={900}>
                {hasTeamScore ? `#${index + 1}` : '-'}
              </Typography>
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" alignItems="center" spacing={0.75} flexWrap="wrap" useFlexGap>
                <Typography
                  variant={isMobile ? "subtitle1" : "h6"}
                  fontWeight={900}
                  noWrap
                >
                  {teamLineup.teamName}
                </Typography>
                {teamLineup.isFallback && (
                  <Tooltip title="Formazione applicata d'ufficio dalla gara precedente">
                    <Chip
                      icon={<Info />}
                      label="Fallback"
                      color="warning"
                      variant="outlined"
                      size="small"
                    />
                  </Tooltip>
                )}
              </Stack>
              <Typography
                variant={isMobile ? "caption" : "body2"}
                color="text.secondary"
                noWrap
              >
                {teamLineup.userName}
              </Typography>
            </Box>
          </Stack>

          <Box
            sx={{
              minWidth: 74,
              px: 1.5,
              py: 0.75,
              borderRadius: 2,
              textAlign: 'center',
              bgcolor: 'rgba(255,255,255,0.055)',
              border: '1px solid rgba(255,255,255,0.10)',
            }}
          >
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800 }}>
              Punti
            </Typography>
            <Typography variant="h6" color={hasTeamScore ? 'primary.main' : 'text.secondary'} sx={{ fontWeight: 900, lineHeight: 1 }}>
              {hasTeamScore ? teamLineup.totalPoints : '-'}
            </Typography>
          </Box>
        </Stack>

        {lineupRows.length > 0 ? (
          <Stack spacing={1}>
            {lineupRows.map((lr: any) => (
              <LineupRiderRow
                key={lr.id}
                lineupRider={lr}
                riderScore={teamLineup.riderScores?.find((rs: any) => rs.rider === lr.rider.name)}
                isMobile={isMobile}
              />
            ))}
          </Stack>
        ) : teamLineup.riderScores?.length > 0 ? (
          <Alert severity="warning" variant="outlined">
            Nessuna formazione per questa gara: punti assegnati come penalità
          </Alert>
        ) : (
          <Alert severity="info" variant="outlined">
            Lineup non ancora impostato
          </Alert>
        )}

        {teamLineup.riderScores?.length > 0 && (
          <Button
            size="small"
            fullWidth
            variant="outlined"
            onClick={onShowScores}
            startIcon={<BarChart />}
            sx={{ mt: 2 }}
          >
            Analisi Punti
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
