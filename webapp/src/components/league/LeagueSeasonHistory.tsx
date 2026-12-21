// webapp/src/components/league/LeagueSeasonHistory.tsx
import React, { useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { EmojiEvents, ExpandMore } from '@mui/icons-material';
import { useQuery } from '@tanstack/react-query';
import { getLeagueSeasonArchive, getLeagueSeasons } from '../../services/api';
import { queryKeys } from '../../services/queryKeys';

interface ArchivedStanding {
  position: number;
  teamId: string;
  teamName: string;
  userName: string;
  totalPoints: number;
  gamesPlayed: number;
}

interface SeasonSummary {
  season: number;
  racesScored: number;
  teamsCount: number;
  champion: ArchivedStanding | null;
}

const SeasonStandings: React.FC<{ leagueId: string; season: number }> = ({ leagueId, season }) => {
  const { data, isLoading } = useQuery({
    queryKey: queryKeys.leagues.seasonArchive(leagueId, season),
    queryFn: () => getLeagueSeasonArchive(leagueId, season),
  });

  if (isLoading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}><CircularProgress size={24} /></Box>;
  }

  const standings: ArchivedStanding[] = data?.archive?.standings ?? [];

  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell>Pos</TableCell>
          <TableCell>Team</TableCell>
          <TableCell>Manager</TableCell>
          <TableCell align="right">Punti</TableCell>
          <TableCell align="right">GP</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {standings.map(standing => (
          <TableRow key={standing.teamId}>
            <TableCell>{standing.position}</TableCell>
            <TableCell>{standing.teamName}</TableCell>
            <TableCell>{standing.userName}</TableCell>
            <TableCell align="right">{standing.totalPoints}</TableCell>
            <TableCell align="right">{standing.gamesPlayed}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};

// Albo d'oro: una riga per stagione archiviata, con la classifica finale a richiesta
export const LeagueSeasonHistory: React.FC<{ leagueId: string }> = ({ leagueId }) => {
  const [expanded, setExpanded] = useState<number | false>(false);
  const { data } = useQuery({
    queryKey: queryKeys.leagues.seasons(leagueId),
    queryFn: () => getLeagueSeasons(leagueId),
    enabled: !!leagueId,
  });

  const seasons: SeasonSummary[] = data?.seasons ?? [];
  if (seasons.length === 0) return null;

  return (
    <Box sx={{ mt: 3 }}>
      <Typography variant="h6" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <EmojiEvents color="warning" /> Albo d'oro
      </Typography>
      {seasons.map(season => (
        <Accordion
          key={season.season}
          expanded={expanded === season.season}
          onChange={(_, isOpen) => setExpanded(isOpen ? season.season : false)}
          disableGutters
        >
          <AccordionSummary expandIcon={<ExpandMore />}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 1.5 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{season.season}</Typography>
              <Typography variant="body2">
                {season.champion
                  ? `${season.champion.teamName} (${season.champion.userName}), ${season.champion.totalPoints} punti`
                  : 'Nessuna squadra classificata'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {season.racesScored} GP · {season.teamsCount} squadre
              </Typography>
            </Box>
          </AccordionSummary>
          <AccordionDetails>
            {expanded === season.season && <SeasonStandings leagueId={leagueId} season={season.season} />}
          </AccordionDetails>
        </Accordion>
      ))}
    </Box>
  );
};
