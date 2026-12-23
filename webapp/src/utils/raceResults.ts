export interface RaceResult {
  rider: {
    id: string;
    name: string;
    number: number;
    team: string;
    category: string;
  };
  position: number | null;
  status: string;
  points?: number;
  time?: string;
  gap?: string;
  totalLaps?: number;
  bestLap?: {
    time: string;
    number?: number;
  };
  gapFirst?: number | null;
  lapsBehind?: number | null;
  averageSpeed?: number | null;
  topSpeed?: number | null;
  fastestLap?: boolean;
}

// Gara e Sprint: il vincitore ha il tempo totale, gli altri il distacco ufficiale ("+2,200", "+1 giro")
export function raceTimeText(result: RaceResult) {
  if (result.position !== 1 && result.status === 'FINISHED') {
    if (result.lapsBehind) return `+${result.lapsBehind} ${result.lapsBehind === 1 ? 'giro' : 'giri'}`;
    if (typeof result.gapFirst === 'number') {
      return `+${result.gapFirst.toLocaleString('it-IT', { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`;
    }
  }
  return result.time || result.gap || '-';
}

export function resultTimeText(result: RaceResult, raceOrSprint: boolean) {
  return raceOrSprint ? raceTimeText(result) : result.bestLap?.time || result.time || '-';
}

export function podiumColor(position: number | null) {
  if (position === 1) return '#FFD700';
  if (position === 2) return '#C0C0C0';
  if (position === 3) return '#CD7F32';
  return 'primary.main';
}

export function resultPositionLabel(result: RaceResult) {
  if (result.status && result.status !== 'FINISHED') return result.status;
  return result.position ?? '-';
}
