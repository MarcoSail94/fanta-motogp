import {
  Avatar, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography
} from '@mui/material';
import { EmojiEvents } from '@mui/icons-material';
import { FastestLapMark } from './FastestLapMark';
import { podiumColor, raceTimeText, resultPositionLabel, type RaceResult } from '../../utils/raceResults';
import { isRaceOrSprint, type RaceSession } from '../../utils/raceSessions';

interface RaceResultsTableProps {
  results: RaceResult[];
  session: RaceSession;
  isTablet: boolean;
}

export function RaceResultsTable({ results, session, isTablet }: RaceResultsTableProps) {
  const showPoints = isRaceOrSprint(session);

  return (
    <TableContainer component={Paper} elevation={0}>
      <Table size={isTablet ? 'small' : 'medium'}>
        <TableHead>
          <TableRow>
            <TableCell>Pos</TableCell>
            <TableCell>Pilota</TableCell>
            <TableCell>Team</TableCell>
            {showPoints ? (
              <>
                <TableCell align="right">Tempo/Gap</TableCell>
                <TableCell align="right">Giri</TableCell>
                <TableCell align="right">Punti</TableCell>
              </>
            ) : (
              <TableCell align="right">Giro veloce</TableCell>
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {results.map((result, index) => {
            const isPodium = typeof result.position === 'number' && result.position <= 3;
            const isDNF = result.status !== 'FINISHED';

            return (
              <TableRow
                key={`${result.rider.id}-${index}`}
                sx={{
                  backgroundColor: isPodium ? `${podiumColor(result.position)}18` : 'inherit',
                  '&:hover': { backgroundColor: 'action.hover' },
                }}
              >
                <TableCell>
                  <Stack direction="row" spacing={1} alignItems="center">
                    {isPodium && <EmojiEvents sx={{ color: podiumColor(result.position), fontSize: 20 }} />}
                    <Typography fontWeight={isPodium ? 900 : 600} color={isDNF ? 'error.main' : 'inherit'}>
                      {resultPositionLabel(result)}
                    </Typography>
                  </Stack>
                </TableCell>
                <TableCell>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Avatar sx={{ width: 30, height: 30, fontSize: '0.8rem', bgcolor: 'primary.main' }}>
                      {result.rider.number}
                    </Avatar>
                    <Typography fontWeight={800}>{result.rider.name}</Typography>
                    {showPoints && result.fastestLap && <FastestLapMark />}
                  </Stack>
                </TableCell>
                <TableCell>
                  <Typography variant="body2" color="text.secondary">
                    {result.rider.team}
                  </Typography>
                </TableCell>
                {showPoints ? (
                  <>
                    <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums' }}>{raceTimeText(result)}</TableCell>
                    <TableCell align="right">{result.totalLaps || '-'}</TableCell>
                    <TableCell align="right">
                      <Typography fontWeight={900} color="primary.main">
                        {result.points || 0}
                      </Typography>
                    </TableCell>
                  </>
                ) : (
                  <TableCell align="right">{result.bestLap?.time || '-'}</TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
