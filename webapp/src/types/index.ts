export type Category = 'MOTOGP' | 'MOTO2' | 'MOTO3';
export type RiderType = 'OFFICIAL' | 'REPLACEMENT' | 'WILDCARD' | 'TEST_RIDER';
export type SessionType = 'SPRINT' | 'RACE' | 'QUALIFYING' | 'FP1' | 'FP2' | 'PR' | 'FP3' | 'SPRINT_QUALIFYING';

export interface Rider {
  id: string;
  name: string;
  number: number;
  team: string;
  category: Category;
  nationality?: string;
  value: number;
  photoUrl?: string | null;
  isActive?: boolean;
  riderType: RiderType;
  totalPoints?: number;
  averagePoints?: number;
}

export interface Race {
  id: string;
  name: string;
  circuit: string;
  country: string;
  startDate: string;
  endDate: string;
  gpDate: string;
  sprintDate?: string | null;
  round: number;
  season: number;
  trackLayoutUrl?: string | null;
  hasResults?: boolean;
  cancelledSessions?: CancelledSession[];
  cancelledRaceCategories?: Category[];
  isCancelled?: boolean;
  motogpWinner?: { name: string; number: number } | null;
}

export interface MyRaceScore {
  raceId: string;
  leagueId: string;
  leagueName: string;
  points: number;
}

export interface RiderPick {
  rider: string;
  riderCategory: Category;
  points: number;
  predicted: number | null;
  actual: number | string | null;
}

export interface RoundSummary {
  leagueId: string;
  leagueName: string;
  teamId: string;
  teamName: string;
  points: number;
  position: number | null;
  positionChange: number | null;
  teamsCount: number;
  bestPick: RiderPick | null;
  worstPick: RiderPick | null;
}

export interface CancelledSession {
  category: Category;
  session: SessionType;
}

export interface RaceCancellationStatus {
  cancelledSessions: CancelledSession[];
  cancelledRaceCategories: Category[];
  isCancelled: boolean;
}

