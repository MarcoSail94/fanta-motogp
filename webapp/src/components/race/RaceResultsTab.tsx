import { Box, CircularProgress, Grid, Stack, Typography } from '@mui/material';
import { Block, SportsScore } from '@mui/icons-material';
import { EmptyState } from '../ui/EmptyState';
import { MobileResultCard } from './MobileResultCard';
import { PodiumStrip } from './PodiumStrip';
import { CategoryFilter, SessionFilter } from './RaceFilters';
import { RaceResultsTable } from './RaceResultsTable';
import type { Category } from '../../types';
import { categoryLabel } from '../../utils/categories';
import { CATEGORY_LABELS, SESSION_LABELS, isSessionCancelled } from '../../utils/raceCancellation';
import type { RaceResult } from '../../utils/raceResults';
import { SESSION_TYPES, isRaceOrSprint, type RaceSession } from '../../utils/raceSessions';

interface RaceResultsTabProps {
  race: any;
  hasSprint: boolean;
  session: RaceSession;
  onSessionChange: (session: RaceSession) => void;
  category: Category;
  onCategoryChange: (category: Category) => void;
  results: RaceResult[];
  isLoading: boolean;
  // Scheda pilota aperta su telefono
  expandedKey: string | null;
  onToggleResult: (key: string) => void;
  isMobile: boolean;
  isTablet: boolean;
}

// Risultati di una sessione e di una categoria: schede su telefono, tabella sugli schermi più grandi
export function RaceResultsTab({
  race, hasSprint, session, onSessionChange, category, onCategoryChange, results, isLoading, expandedKey, onToggleResult,
  isMobile, isTablet
}: RaceResultsTabProps) {
  const sessionType = SESSION_TYPES[session];

  return (
    <>
      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, md: 7 }}>
          <Typography variant="subtitle2" gutterBottom fontWeight={900}>
            Sessione
          </Typography>
          <SessionFilter
            value={session}
            onChange={onSessionChange}
            hasSprint={hasSprint}
            season={race.season}
            category={category}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 5 }}>
          <Typography variant="subtitle2" gutterBottom fontWeight={900}>
            Categoria
          </Typography>
          <CategoryFilter
            value={category}
            onChange={onCategoryChange}
          />
        </Grid>
      </Grid>

      {!isMobile && isRaceOrSprint(session) && <PodiumStrip results={results} />}

      {isLoading ? (
        <Box display="flex" justifyContent="center" p={4}>
          <CircularProgress />
        </Box>
      ) : results.length > 0 ? (
        isMobile ? (
          <Stack spacing={1}>
            {results.map((result, index) => {
              const resultKey = `${session}-${category}-${result.rider.id}-${index}`;

              return (
                <MobileResultCard
                  key={resultKey}
                  result={result}
                  selectedSession={session}
                  expanded={expandedKey === resultKey}
                  onToggle={() => onToggleResult(resultKey)}
                />
              );
            })}
          </Stack>
        ) : (
          <RaceResultsTable results={results} session={session} isTablet={isTablet} />
        )
      ) : isSessionCancelled(race, category, sessionType) ? (
        <EmptyState
          icon={<Block sx={{ fontSize: 54 }} />}
          title="Sessione annullata"
          description={`${SESSION_LABELS[sessionType]} ${CATEGORY_LABELS[category]} è stata annullata dall'organizzazione.`}
        />
      ) : (
        <EmptyState
          icon={<SportsScore sx={{ fontSize: 54 }} />}
          title="Risultati non disponibili"
          description={`Non ci sono ancora dati per ${session.toUpperCase()} ${categoryLabel(category)}.`}
        />
      )}
    </>
  );
}
