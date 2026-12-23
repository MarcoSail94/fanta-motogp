import { Box, Grid, Paper, Stack, Typography } from '@mui/material';
import { WorkspacePremium } from '@mui/icons-material';
import { podiumColor, type RaceResult } from '../../utils/raceResults';

export function PodiumStrip({ results }: { results: RaceResult[] }) {
  const podium = results
    .filter((result) => typeof result.position === 'number' && result.position <= 3)
    .sort((a, b) => (a.position || 99) - (b.position || 99));

  if (podium.length === 0) return null;

  return (
    <Grid container spacing={1.5} sx={{ mb: 3 }}>
      {podium.map((result) => (
        <Grid key={result.rider.id} size={{ xs: 12, sm: 4 }}>
          <Paper
            sx={{
              p: 1.75,
              height: '100%',
              border: '1px solid',
              borderColor: `${podiumColor(result.position)}66`,
              background: `linear-gradient(135deg, ${podiumColor(result.position)}22, rgba(26,26,35,0.92) 70%)`,
            }}
          >
            <Stack direction="row" spacing={1.25} alignItems="center">
              <WorkspacePremium sx={{ color: podiumColor(result.position), fontSize: 34 }} />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="caption" color="text.secondary" fontWeight={800}>
                  P{result.position}
                </Typography>
                <Typography fontWeight={900} noWrap>
                  {result.rider.name}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap>
                  {result.rider.team}
                </Typography>
              </Box>
              <Typography variant="h6" color="primary.main" fontWeight={900} sx={{ ml: 'auto' }}>
                {result.points ?? 0}
              </Typography>
            </Stack>
          </Paper>
        </Grid>
      ))}
    </Grid>
  );
}
