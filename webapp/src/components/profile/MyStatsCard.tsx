// webapp/src/components/profile/MyStatsCard.tsx
// Statistiche dell'utente in tutte le leghe e le stagioni: record, confronto con gli avversari, piloti e stagioni
import type { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  Link,
  Stack,
  Typography,
} from '@mui/material';
import { EmojiEvents, Timeline } from '@mui/icons-material';
import type { MyRoundRecord, MySeason, MyStats } from '../../types';
import { categoryLabel } from '../../utils/categories';
import { decimal } from '../../utils/numbers';
import { shortRaceName } from '../../utils/raceNames';
import { TopRiders } from '../TopRiders';
import { EmptyState } from '../ui/EmptyState';
import { Fact } from '../ui/StatCard';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box>
      <Typography fontWeight={900} sx={{ mb: 1 }}>{title}</Typography>
      {children}
    </Box>
  );
}

function RecordFact({ title, record }: { title: string; record: MyRoundRecord }) {
  return (
    <Fact
      value={`${decimal(record.points)} pt`}
      label={
        <>
          {title}: {shortRaceName(record.name)} {record.season}
          <br />
          {record.leagueName}, {record.position}° su {record.teamsCount}
        </>
      }
    />
  );
}

// Vince chi fa meno punti: a parole si capisce, con un segno meno verde no
function CategoryAdvantage({ category, advantage }: MyStats['categories'][number]) {
  if (advantage === null) return null;

  const text = advantage === 0 ? 'Pari' : `${decimal(Math.abs(advantage))} ${advantage > 0 ? 'in meno' : 'in più'}`;
  return (
    <Fact
      value={<Box component="span" sx={{ color: advantage > 0 ? 'success.main' : advantage < 0 ? 'error.main' : undefined }}>{text}</Box>}
      label={categoryLabel(category)}
    />
  );
}

function SeasonsList({ seasons }: { seasons: MySeason[] }) {
  return (
    <Stack divider={<Divider />}>
      {seasons.map(row => (
        <Stack key={`${row.leagueId}-${row.season}`} direction="row" spacing={1.5} alignItems="center" sx={{ py: 1 }}>
          <Typography fontWeight={900} sx={{ fontVariantNumeric: 'tabular-nums' }}>{row.season}</Typography>
          <Box sx={{ minWidth: 0, flexGrow: 1 }}>
            <Typography variant="body2" fontWeight={800} noWrap>
              <Link component={RouterLink} to={`/leagues/${row.leagueId}`} color="inherit" underline="hover">{row.leagueName}</Link>
            </Typography>
            <Typography variant="caption" color="text.secondary" component="div">
              {row.wins} vinte su {row.rounds}, media {decimal(row.average)}
            </Typography>
          </Box>
          {row.isFinal && row.position === 1 && <EmojiEvents titleAccess="Campione" sx={{ color: '#FFD700', fontSize: 18 }} />}
          <Typography fontWeight={800} sx={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            {row.position !== null ? `${row.position}° su ${row.teamsCount}` : '–'}
          </Typography>
        </Stack>
      ))}
    </Stack>
  );
}

function Content({ stats }: { stats: MyStats }) {
  const hasRivals = stats.categories.some(({ advantage }) => advantage !== null);

  return (
    <Stack spacing={3}>
      {stats.bestRound && (
        <Section title="Record">
          <Stack direction="row" spacing={3} flexWrap="wrap" useFlexGap>
            <RecordFact title="La migliore" record={stats.bestRound} />
            {stats.worstRound && <RecordFact title="La peggiore" record={stats.worstRound} />}
          </Stack>
        </Section>
      )}

      {hasRivals && (
        <Section title="Contro gli avversari">
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
            {stats.categories.map(entry => <CategoryAdvantage key={entry.category} {...entry} />)}
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
            I tuoi punti a giornata rispetto alla media di chi aveva una formazione. Meno è meglio.
          </Typography>
        </Section>
      )}

      <Section title="I tuoi piloti migliori">
        <TopRiders riders={stats.riders} />
      </Section>

      <Section title="Stagioni">
        <SeasonsList seasons={stats.seasons} />
      </Section>
    </Stack>
  );
}

export function MyStatsCard({ stats, isLoading }: { stats?: MyStats; isLoading: boolean }) {
  return (
    <Card sx={{ mb: 3 }}>
      <CardContent>
        <Typography variant="h6" gutterBottom>
          Le Tue Statistiche
        </Typography>
        {isLoading ? (
          <Box display="flex" justifyContent="center" py={5}>
            <CircularProgress size={28} />
          </Box>
        ) : !stats ? (
          <Alert severity="warning">Statistiche temporaneamente non disponibili.</Alert>
        ) : stats.rounds === 0 ? (
          <EmptyState
            icon={<Timeline sx={{ fontSize: 46 }} />}
            title="Ancora nessuna giornata"
            description="Record, medie e piloti migliori compaiono dopo il primo GP con una tua squadra."
          />
        ) : (
          <Content stats={stats} />
        )}
      </CardContent>
    </Card>
  );
}
