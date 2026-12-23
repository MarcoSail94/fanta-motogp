// webapp/src/components/TopRiders.tsx
import { Link as RouterLink } from 'react-router-dom';
import { Box, Link, Stack, Typography } from '@mui/material';
import type { TopRiders as TopRidersData } from '../types';
import { categoryLabel } from '../utils/categories';
import { decimal, roundsText } from '../utils/numbers';

// I piloti con la media punti più bassa di ogni categoria, nella lega o fra i propri
export function TopRiders({ riders, showTeam = false }: { riders: TopRidersData; showTeam?: boolean }) {
  const { minRounds, byCategory } = riders;

  if (byCategory.every(({ riders: ranking }) => ranking.length === 0)) {
    return <Typography variant="body2" color="text.secondary">Nessun pilota schierato abbastanza spesso.</Typography>;
  }

  return (
    <>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', rowGap: 2, columnGap: 3 }}>
        {byCategory.map(({ category, riders: ranking }) => (
          <Box key={category}>
            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800, display: 'block', mb: 0.5 }}>
              {categoryLabel(category)}
            </Typography>
            {ranking.length === 0 && (
              <Typography variant="body2" color="text.secondary">Nessuno abbastanza spesso.</Typography>
            )}
            <Stack spacing={0.75}>
              {ranking.map((rider, index) => (
                <Stack key={rider.name} direction="row" spacing={1} alignItems="center">
                  <Typography fontWeight={900} sx={{ width: 24, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{index + 1}°</Typography>
                  <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                    <Typography variant="body2" fontWeight={800}>
                      {rider.riderId ? (
                        <Link component={RouterLink} to={`/riders/${rider.riderId}`} color="inherit" underline="hover">
                          {rider.name}
                        </Link>
                      ) : rider.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" component="div" noWrap>
                      {roundsText(rider.rounds)}{showTeam && ` · ${rider.teamName}`}
                    </Typography>
                  </Box>
                  <Typography fontWeight={800} sx={{ fontVariantNumeric: 'tabular-nums' }}>{decimal(rider.average)}</Typography>
                </Stack>
              ))}
            </Stack>
          </Box>
        ))}
      </Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
        Punti medi nelle giornate in cui erano schierati{minRounds > 1 && `, con almeno ${minRounds} in campo`}. Più sono bassi, meglio è.
      </Typography>
    </>
  );
}
