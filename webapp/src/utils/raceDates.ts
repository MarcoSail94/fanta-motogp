import { parseISO } from 'date-fns';

interface RaceDateLike {
  gpDate: string;
  sprintDate?: string | null;
  startDate?: string | null;
}

export function getSprintDate(race: RaceDateLike) {
  if (!race.sprintDate) return null;
  return parseISO(race.sprintDate);
}

export function getGpDate(race: RaceDateLike) {
  return parseISO(race.gpDate);
}

export function getRaceEndDate(race: { endDate: string }) {
  return parseISO(race.endDate);
}

// Stessa regola del backend: inizio Sprint, oppure inizio evento se gli orari non sono pubblicati
export function getLineupDeadlineDate(race: RaceDateLike) {
  return getSprintDate(race) || (race.startDate ? parseISO(race.startDate) : getGpDate(race));
}
