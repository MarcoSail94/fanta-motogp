import {
  Alert, Box, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography
} from '@mui/material';
import { Info, WorkspacePremium } from '@mui/icons-material';
import { LeagueSeasonHistory } from './LeagueSeasonHistory';
import { MobileStandingCard } from './MobileStandingCard';
import type { LeagueStanding } from './MobileStandingCard';
import { PositionChange } from './PositionChange';

interface LeagueStandingsTabProps {
  leagueId: string;
  season: number;
  standings: LeagueStanding[];
  userId?: string;
  isMobile: boolean;
  isTablet: boolean;
}

export function LeagueStandingsTab({ leagueId, season, standings, userId, isMobile, isTablet }: LeagueStandingsTabProps) {
  return (
    <>
      {standings.length > 0 && (
        <Alert severity="info" variant="outlined" icon={<Info fontSize="small" />} sx={{ mb: 1.5, py: 0 }}>
          Stagione {season} · vince chi fa meno punti
        </Alert>
      )}
      {isMobile ? (
        // Layout Mobile - Cards
        <Box>
          {standings.map((standing, index) => {
            const position = index + 1;
            const isUserTeam = standing.userId === userId;
            const gapFromLeader = index > 0 ? standing.totalPoints - standings[0].totalPoints : null;

            return (
              <MobileStandingCard
                key={standing.teamId}
                standing={standing}
                position={position}
                isUserTeam={isUserTeam}
                gapFromLeader={gapFromLeader}
              />
            );
          })}
        </Box>
      ) : (
        // Layout Desktop - Tabella
        <TableContainer component={Paper}>
          <Table size={isTablet ? "small" : "medium"}>
            <TableHead>
              <TableRow>
                <TableCell>Pos</TableCell>
                <TableCell>Team</TableCell>
                <TableCell>Manager</TableCell>
                <TableCell align="right">Punti Totali</TableCell>
                <TableCell align="right">Ultima giornata</TableCell>
                <TableCell align="right">Gap Prec.</TableCell>
                <TableCell align="right">Gap Succ.</TableCell>
                <TableCell align="center">Posizioni</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {standings.map((standing, index) => {
                const position = index + 1;
                const isUserTeam = standing.userId === userId;
                const prevPoints = index > 0 ? standings[index - 1].totalPoints : null;
                const nextPoints = index < standings.length - 1 ? standings[index + 1].totalPoints : null;
                const gapPrev = prevPoints !== null ? standing.totalPoints - prevPoints : null;
                const gapNext = nextPoints !== null ? nextPoints - standing.totalPoints : null;

                return (
                  <TableRow
                    key={standing.teamId}
                    sx={{
                      backgroundColor: isUserTeam ? 'action.selected' : 'inherit',
                      '&:hover': { backgroundColor: 'action.hover' }
                    }}
                  >
                    <TableCell>
                      <Box display="flex" alignItems="center" gap={1}>
                        {position === 1 && <WorkspacePremium sx={{ color: '#FFD700' }} />}
                        {position === 2 && <WorkspacePremium sx={{ color: '#C0C0C0' }} />}
                        {position === 3 && <WorkspacePremium sx={{ color: '#CD7F32' }} />}
                        <Typography variant="h6">{position}</Typography>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Typography fontWeight={isUserTeam ? 'bold' : 'normal'}>
                        {standing.teamName}
                      </Typography>
                    </TableCell>
                    <TableCell>{standing.userName}</TableCell>
                    <TableCell align="right">
                      <Typography variant="h6">{standing.totalPoints || 0}</Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Typography variant="body2" color="text.secondary">
                        {standing.lastRacePoints !== null && standing.lastRacePoints !== undefined
                          ? `${standing.lastRacePoints} pt`
                          : '-'}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      {gapPrev !== null ? (
                        <Typography variant="body2" color="error.main">
                          +{gapPrev}
                        </Typography>
                      ) : (
                        '-'
                      )}
                    </TableCell>
                    <TableCell align="right">
                      {gapNext !== null ? (
                         <Typography variant="body2" color="success.main">
                         -{gapNext}
                       </Typography>
                      ) : (
                        '-'
                      )}
                    </TableCell>
                    <TableCell align="center">
                      <PositionChange value={standing.positionChange} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      <LeagueSeasonHistory leagueId={leagueId} />
    </>
  );
}
