import { differenceInDays, isPast, parseISO } from 'date-fns';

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

// Gara da mostrare per prima: quella finita da non più di 3 giorni, altrimenti la prossima, o l'ultima a stagione conclusa
export function getDefaultRace<T extends RaceDateLike & { id: string }>(races: T[]): T | undefined {
  const sorted = [...races].sort((a, b) => getGpDate(a).getTime() - getGpDate(b).getTime());
  const nextIndex = sorted.findIndex((race) => !isPast(getGpDate(race)));
  if (nextIndex === -1) return sorted[sorted.length - 1];

  const previous = sorted[nextIndex - 1];
  return previous && differenceInDays(new Date(), getGpDate(previous)) <= 3 ? previous : sorted[nextIndex];
}
