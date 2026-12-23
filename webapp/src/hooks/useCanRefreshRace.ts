import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getAllRaces, getMyLeagues } from '../services/api';
import { queryKeys } from '../services/queryKeys';
import { useAuth } from '../contexts/AuthContext';
import { getGpDate } from '../utils/raceDates';

// Chi amministra una lega può far riscaricare i risultati, ma solo dell'ultima gara disputata
export function useCanRefreshRace(race: any): boolean {
  const { user } = useAuth();

  const { data: myLeaguesData } = useQuery({
    queryKey: queryKeys.leagues.mine,
    queryFn: getMyLeagues,
    enabled: !!user,
  });

  const isLeagueAdmin = useMemo(() => (
    myLeaguesData?.leagues?.some((league: any) => league.isAdmin || league.role === 'ADMIN') || false
  ), [myLeaguesData]);

  const { data: seasonRacesData } = useQuery({
    queryKey: queryKeys.races.all(race?.season),
    queryFn: () => getAllRaces(race.season),
    enabled: isLeagueAdmin && !!race?.season,
  });

  const latestCompletedRaceId = useMemo(() => {
    const now = new Date();
    const completedRaces = seasonRacesData?.races
      ?.filter((race: any) => getGpDate(race) <= now)
      .sort((a: any, b: any) => getGpDate(b).getTime() - getGpDate(a).getTime());

    return completedRaces?.[0]?.id || null;
  }, [seasonRacesData]);

  return Boolean(isLeagueAdmin && race && latestCompletedRaceId === race.id);
}
