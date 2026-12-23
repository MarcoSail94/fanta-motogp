// Statistiche di un pilota calcolate dai risultati salvati (gara, Sprint e qualifica).
// Le posizioni arrivano già "pubbliche": null per chi non è classificato (vale lo status).

export type StatsSession = 'RACE' | 'SPRINT' | 'QUALIFYING';

export interface StatsResult {
  session: StatsSession;
  position: number | null;
  status: string;
  points: number;
  category: string;
  team: string | null;
  fastestLap?: boolean;
  race: {
    id: string;
    name: string;
    round: number;
    season: number;
    gpDate: Date;
  };
}

export interface SeasonStats {
  races: number;
  wins: number;
  podiums: number;
  top10: number;
  dnf: number;
  sprints: number;
  sprintWins: number;
  sprintPodiums: number;
  points: number;
  avgFinish: number | null;
  bestFinish: number | null;
  poles: number;
  frontRows: number;
  fastestLaps: number;
  avgQualifying: number | null;
  avgPositionsGained: number | null;
}

export interface RoundRow {
  round: number;
  raceId: string;
  name: string;
  qualifying: number | null;
  sprint: number | null;
  sprintStatus: string | null;
  race: number | null;
  raceStatus: string | null;
  points: number;
}

export const average = (values: number[]) =>
  values.length > 0 ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10 : null;

// Classificato = ha finito: i risultati più vecchi hanno anche ritirati con una posizione (es. 27° e DNF)
const finishPosition = (result: Pick<StatsResult, 'position' | 'status' | 'session'>) =>
  result.session === 'QUALIFYING' || result.status === 'FINISHED' ? result.position : null;

export const summarizeSeason = (results: readonly StatsResult[]): SeasonStats => {
  const races = results.filter(result => result.session === 'RACE');
  const sprints = results.filter(result => result.session === 'SPRINT');
  const qualifying = results.filter(result => result.session === 'QUALIFYING');
  const raceFinishes = races.map(finishPosition);
  const sprintFinishes = sprints.map(finishPosition);
  const finishes = raceFinishes.filter((position): position is number => position !== null);
  const gridByRace = new Map(qualifying.map(result => [result.race.id, result.position]));

  const gained = races.flatMap(result => {
    const grid = gridByRace.get(result.race.id);
    const finish = finishPosition(result);
    return finish !== null && grid !== null && grid !== undefined ? [grid - finish] : [];
  });

  return {
    races: races.length,
    wins: raceFinishes.filter(position => position === 1).length,
    podiums: raceFinishes.filter(position => position !== null && position <= 3).length,
    top10: raceFinishes.filter(position => position !== null && position <= 10).length,
    dnf: raceFinishes.filter(position => position === null).length,
    sprints: sprints.length,
    sprintWins: sprintFinishes.filter(position => position === 1).length,
    sprintPodiums: sprintFinishes.filter(position => position !== null && position <= 3).length,
    points: [...races, ...sprints].reduce((sum, result) => sum + (result.points || 0), 0),
    avgFinish: average(finishes),
    bestFinish: finishes.length > 0 ? Math.min(...finishes) : null,
    poles: qualifying.filter(result => result.position === 1).length,
    frontRows: qualifying.filter(result => result.position !== null && result.position <= 3).length,
    fastestLaps: races.filter(result => result.fastestLap === true).length,
    avgQualifying: average(qualifying.map(result => result.position).filter((p): p is number => p !== null)),
    avgPositionsGained: average(gained),
  };
};

// Una riga per GP corso: posizioni in qualifica, Sprint e gara, punti mondiali del weekend
export const buildRounds = (results: readonly StatsResult[]): RoundRow[] => {
  const rows = new Map<string, RoundRow>();
  for (const result of results) {
    const row = rows.get(result.race.id) ?? {
      round: result.race.round,
      raceId: result.race.id,
      name: result.race.name.trim(),
      qualifying: null,
      sprint: null,
      sprintStatus: null,
      race: null,
      raceStatus: null,
      points: 0,
    };
    if (result.session === 'QUALIFYING') row.qualifying = result.position;
    if (result.session === 'SPRINT') {
      row.sprint = finishPosition(result);
      row.sprintStatus = result.status;
      row.points += result.points || 0;
    }
    if (result.session === 'RACE') {
      row.race = finishPosition(result);
      row.raceStatus = result.status;
      row.points += result.points || 0;
    }
    rows.set(result.race.id, row);
  }
  return [...rows.values()].sort((a, b) => a.round - b.round);
};

export interface HeadToHead {
  racesTogether: number;
  raceAhead: number;
  raceBehind: number;
  qualifyingAhead: number;
  qualifyingBehind: number;
}

// Confronto diretto: conta solo i GP in cui entrambi sono classificati in quella sessione
export const headToHead = (riderRounds: readonly RoundRow[], mateRounds: readonly RoundRow[]): HeadToHead => {
  const mateByRace = new Map(mateRounds.map(row => [row.raceId, row]));
  const outcome = { racesTogether: 0, raceAhead: 0, raceBehind: 0, qualifyingAhead: 0, qualifyingBehind: 0 };

  for (const row of riderRounds) {
    const mate = mateByRace.get(row.raceId);
    if (!mate) continue;
    outcome.racesTogether++;
    if (row.race !== null && mate.race !== null) {
      if (row.race < mate.race) outcome.raceAhead++;
      else outcome.raceBehind++;
    }
    if (row.qualifying !== null && mate.qualifying !== null) {
      if (row.qualifying < mate.qualifying) outcome.qualifyingAhead++;
      else outcome.qualifyingBehind++;
    }
  }
  return outcome;
};

export interface PredictionStats {
  picks: number;
  exact: number;
  withinTwo: number;
  avgError: number | null;
}

// Pronostici del Fanta su questo pilota, confrontati con la sua posizione d'arrivo in gara
export const predictionStats = (picks: ReadonlyArray<{ predicted: number; actual: number | null }>): PredictionStats => {
  const errors = picks
    .filter(pick => pick.actual !== null)
    .map(pick => Math.abs(pick.predicted - (pick.actual as number)));
  return {
    picks: picks.length,
    exact: errors.filter(error => error === 0).length,
    withinTwo: errors.filter(error => error <= 2).length,
    avgError: average(errors),
  };
};

export interface StandingRow {
  riderId: string;
  points: number;
  wins: number;
}

// Posizione nel mondiale di categoria: punti, poi vittorie
export const standingPosition = (rows: readonly StandingRow[], riderId: string) => {
  const sorted = [...rows].sort((a, b) => b.points - a.points || b.wins - a.wins);
  const index = sorted.findIndex(row => row.riderId === riderId);
  return index >= 0 ? { position: index + 1, of: sorted.length } : null;
};

// Il valore più frequente (categoria o team di una stagione), a parità il più recente
export const mostFrequent = <T>(values: readonly T[]): T | null => {
  const counts = new Map<T, number>();
  values.forEach(value => counts.set(value, (counts.get(value) ?? 0) + 1));
  let best: T | null = null;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count >= bestCount) {
      best = value;
      bestCount = count;
    }
  }
  return best;
};
