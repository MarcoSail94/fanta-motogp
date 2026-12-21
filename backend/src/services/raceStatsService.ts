// Statistiche di un GP calcolate dai risultati salvati: podio con distacchi, rimonte, ritiri,
// Sprint e gara a confronto, mondiale dopo il GP e riepilogo del Fanta.
// Le posizioni arrivano già "pubbliche": null per chi non è classificato.

export type RaceStatsSession = 'RACE' | 'SPRINT' | 'QUALIFYING';

export interface RaceStatsResult {
  riderId: string;
  name: string;
  number: number | null;
  team: string | null;
  category: string;
  session: RaceStatsSession;
  position: number | null;
  status: string;
  time: string | null;
  totalLaps: number | null;
  points: number;
  // Distacco ufficiale dal vincitore, quando è stato salvato dalla classifica
  gapFirst?: number | null;
  lapsBehind?: number | null;
}

// "40:09.249", "1:02:09.249" → secondi
export const parseRaceTime = (time: string | null | undefined): number | null => {
  if (!time) return null;
  const parts = time.trim().split(':').map(Number);
  if (parts.length < 2 || parts.some(part => Number.isNaN(part))) return null;
  return parts.reduce((total, part) => total * 60 + part, 0);
};

// Classificato = ha finito (i risultati più vecchi hanno anche ritirati con una posizione)
const finishOf = (result: Pick<RaceStatsResult, 'position' | 'status'>) =>
  result.status === 'FINISHED' ? result.position : null;

const byFinish = (a: RaceStatsResult, b: RaceStatsResult) =>
  (finishOf(a) ?? Number.POSITIVE_INFINITY) - (finishOf(b) ?? Number.POSITIVE_INFINITY);

export interface PodiumEntry {
  position: number;
  riderId: string;
  name: string;
  number: number | null;
  team: string | null;
  grid: number | null;
  gapSeconds: number | null;
  lapsDown: number | null;
}

export interface CategoryRaceStats {
  starters: number;
  finishers: number;
  podium: PodiumEntry[];
  gainers: Array<{ riderId: string; name: string; grid: number; finish: number; gained: number }>;
  losers: Array<{ riderId: string; name: string; grid: number; finish: number; gained: number }>;
  retirements: Array<{ riderId: string; name: string; status: string; laps: number | null; raceLaps: number | null; grid: number | null }>;
  weekend: Array<{ riderId: string; name: string; sprint: number | null; race: number | null; points: number }>;
}

export const buildCategoryRaceStats = (results: readonly RaceStatsResult[]): CategoryRaceStats => {
  const race = results.filter(result => result.session === 'RACE').sort(byFinish);
  const sprint = results.filter(result => result.session === 'SPRINT');
  const gridByRider = new Map(
    results.filter(result => result.session === 'QUALIFYING').map(result => [result.riderId, result.position])
  );

  const winner = race.find(result => finishOf(result) === 1);
  const winnerTime = parseRaceTime(winner?.time);
  const raceLaps = winner?.totalLaps ?? null;

  const podium: PodiumEntry[] = race
    .filter(result => {
      const finish = finishOf(result);
      return finish !== null && finish <= 3;
    })
    .map(result => {
      const finish = finishOf(result)!;
      const officialGap = result.gapFirst !== null && result.gapFirst !== undefined && result.lapsBehind === 0;
      const lapsDown = result.lapsBehind !== null && result.lapsBehind !== undefined
        ? result.lapsBehind
        : raceLaps !== null && result.totalLaps !== null ? raceLaps - result.totalLaps : 0;
      const time = parseRaceTime(result.time);
      return {
        position: finish,
        riderId: result.riderId,
        name: result.name,
        number: result.number,
        team: result.team,
        grid: gridByRider.get(result.riderId) ?? null,
        gapSeconds: finish === 1 || lapsDown > 0
          ? null
          : officialGap
          ? Math.round(result.gapFirst! * 1000) / 1000
          : time === null || winnerTime === null
          ? null
          : Math.round((time - winnerTime) * 1000) / 1000,
        lapsDown: lapsDown > 0 ? lapsDown : null,
      };
    });

  const moves = race.flatMap(result => {
    const finish = finishOf(result);
    const grid = gridByRider.get(result.riderId);
    return finish !== null && grid !== null && grid !== undefined
      ? [{ riderId: result.riderId, name: result.name, grid, finish, gained: grid - finish }]
      : [];
  });

  const sprintByRider = new Map(sprint.map(result => [result.riderId, result]));
  const weekend = sprint.length === 0
    ? []
    : race
        .map(result => {
          const sprintResult = sprintByRider.get(result.riderId);
          return {
            riderId: result.riderId,
            name: result.name,
            sprint: sprintResult ? finishOf(sprintResult) : null,
            race: finishOf(result),
            points: (result.points || 0) + (sprintResult?.points || 0),
          };
        })
        .concat(
          sprint
            .filter(result => !race.some(raceResult => raceResult.riderId === result.riderId))
            .map(result => ({ riderId: result.riderId, name: result.name, sprint: finishOf(result), race: null, points: result.points || 0 }))
        )
        .filter(entry => entry.points > 0)
        .sort((a, b) => b.points - a.points || (a.race ?? 99) - (b.race ?? 99))
        .slice(0, 5);

  return {
    starters: race.filter(result => result.status !== 'DNS').length,
    finishers: race.filter(result => finishOf(result) !== null).length,
    podium,
    gainers: moves.filter(move => move.gained > 0).sort((a, b) => b.gained - a.gained || a.finish - b.finish).slice(0, 3),
    losers: moves.filter(move => move.gained < 0).sort((a, b) => a.gained - b.gained || a.finish - b.finish).slice(0, 3),
    retirements: race
      .filter(result => finishOf(result) === null)
      .map(result => ({
        riderId: result.riderId,
        name: result.name,
        status: result.status,
        laps: result.totalLaps,
        raceLaps,
        grid: gridByRider.get(result.riderId) ?? null,
      }))
      .sort((a, b) => (b.laps ?? -1) - (a.laps ?? -1)),
    weekend,
  };
};

export interface StandingInput {
  riderId: string;
  name: string;
  before: number;
  after: number;
  winsBefore: number;
  winsAfter: number;
}

export interface StandingAfterRace {
  position: number;
  previousPosition: number | null;
  riderId: string;
  name: string;
  points: number;
  gained: number;
}

// Classifica del mondiale dopo il GP, con la posizione di prima per mostrare chi sale e chi scende
export const standingsAfterRace = (rows: readonly StandingInput[], limit = 5): StandingAfterRace[] => {
  const before = rows
    .filter(row => row.before > 0)
    .sort((a, b) => b.before - a.before || b.winsBefore - a.winsBefore);
  const previous = new Map(before.map((row, index) => [row.riderId, index + 1]));

  return [...rows]
    .sort((a, b) => b.after - a.after || b.winsAfter - a.winsAfter)
    .slice(0, limit)
    .map((row, index) => ({
      position: index + 1,
      previousPosition: previous.get(row.riderId) ?? null,
      riderId: row.riderId,
      name: row.name,
      points: row.after,
      gained: row.after - row.before,
    }));
};

export interface FantaRoundSummary {
  lineups: number;
  teams: number;
  avgScore: number | null;
  bestScore: number | null;
  exact: number;
  avgError: number | null;
}

// Fanta della giornata, aggregato su tutte le leghe (nessun nome di squadra o utente).
// Nel gioco vince chi fa meno punti: il miglior punteggio è il più basso.
export const fantaRoundSummary = (
  picks: ReadonlyArray<{ predicted: number; actual: number | null }>,
  lineups: number,
  teamScores: readonly number[]
): FantaRoundSummary => {
  const errors = picks.filter(pick => pick.actual !== null).map(pick => Math.abs(pick.predicted - (pick.actual as number)));
  const round1 = (value: number) => Math.round(value * 10) / 10;

  return {
    lineups,
    teams: teamScores.length,
    avgScore: teamScores.length > 0 ? round1(teamScores.reduce((sum, score) => sum + score, 0) / teamScores.length) : null,
    bestScore: teamScores.length > 0 ? Math.min(...teamScores) : null,
    exact: errors.filter(error => error === 0).length,
    avgError: errors.length > 0 ? round1(errors.reduce((sum, error) => sum + error, 0) / errors.length) : null,
  };
};
