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

// Piloti con la media punti più bassa, per categoria
export interface TopRiders {
  // Giornate in campo necessarie per comparire
  minRounds: number;
  byCategory: Array<{
    category: Category;
    riders: Array<{ riderId: string | null; name: string; teamName: string; rounds: number; average: number }>;
  }>;
}

export interface RoundWinner {
  raceId: string;
  name: string;
  round: number;
  points: number;
  // Più di una a pari merito: allora non c'è un vantaggio sul secondo
  teams: Array<{ teamId: string; teamName: string }>;
  margin: number | null;
}

export interface LeagueTeamStats {
  teamId: string;
  teamName: string;
  userId: string;
  userName: string;
  rounds: number;
  wins: number;
  average: number;
  best: number | null;
  worst: number | null;
  byCategory: Record<Category, number | null>;
}

export interface LeagueStats {
  season: number | null;
  seasons: number[];
  currentSeason: number;
  stats: {
    roundsPlayed: number;
    winners: RoundWinner[];
    teams: LeagueTeamStats[];
    riders: TopRiders;
  } | null;
}

export interface MySeason {
  leagueId: string;
  leagueName: string;
  season: number;
  position: number | null;
  teamsCount: number;
  points: number | null;
  rounds: number;
  wins: number;
  average: number;
  isFinal: boolean;
}

export interface MyRoundRecord {
  raceId: string;
  name: string;
  season: number;
  leagueName: string;
  points: number;
  position: number;
  teamsCount: number;
}

// Statistiche dell'utente in tutte le leghe e le stagioni
export interface MyStats {
  leagues: number;
  teams: number;
  rounds: number;
  races: number;
  wins: number;
  podiums: number;
  titles: number;
  average: number | null;
  bestSeason: MySeason | null;
  bestRound: MyRoundRecord | null;
  worstRound: MyRoundRecord | null;
  // Punti in meno degli avversari a giornata; null senza avversari con una formazione
  categories: Array<{ category: Category; advantage: number | null }>;
  riders: TopRiders;
  seasons: MySeason[];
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

