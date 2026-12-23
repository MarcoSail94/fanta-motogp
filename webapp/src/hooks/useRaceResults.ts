import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getQualifyingResults, getRaceResults } from '../services/api';
import { queryKeys } from '../services/queryKeys';
import type { Category } from '../types';
import type { RaceResult } from '../utils/raceResults';
import { SESSION_TYPES, isPracticeSession, type PracticeSession, type RaceSession } from '../utils/raceSessions';

// Risultati della sessione scelta: qualifiche e prove si scaricano solo quando si aprono
export function useRaceResults(raceId: string | undefined, ready: boolean, session: RaceSession, category: Category) {
  const { data: raceResultsData, isLoading: loadingRaceResults } = useQuery({
    queryKey: queryKeys.races.results(raceId),
    queryFn: () => getRaceResults(raceId!),
    enabled: !!raceId && ready,
  });

  const { data: qualifyingData, isLoading: loadingQualifying } = useQuery({
    queryKey: queryKeys.races.qualifying(raceId),
    queryFn: () => getQualifyingResults(raceId!),
    enabled: !!raceId && ready && session === 'qualifying',
  });

  const { data: practiceData, isLoading: loadingPractice } = useQuery({
    queryKey: queryKeys.races.practice(raceId, session),
    queryFn: () => getRaceResults(raceId!, session as PracticeSession),
    enabled: !!raceId && ready && isPracticeSession(session),
  });

  const results: RaceResult[] = useMemo(() => {
    if (session === 'qualifying') {
      return qualifyingData?.results?.[category] || [];
    }

    if (isPracticeSession(session)) {
      return practiceData?.results?.[SESSION_TYPES[session]]?.[category] || [];
    }

    const sessionKey = session.toUpperCase() as 'RACE' | 'SPRINT';
    return raceResultsData?.results?.[sessionKey]?.[category] || [];
  }, [session, category, raceResultsData, qualifyingData, practiceData]);

  const isLoading = session === 'qualifying'
    ? loadingQualifying
    : isPracticeSession(session)
    ? loadingPractice
    : loadingRaceResults;

  return { results, isLoading };
}
