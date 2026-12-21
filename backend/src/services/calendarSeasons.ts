// Stagioni da sincronizzare: quella richiesta, oppure l'anno in corso più il successivo,
// perché il calendario nuovo esce a fine anno (il 2027 era pubblicato già a dicembre 2026)
export const calendarSeasonsToSync = (requestedYear: unknown, now: Date = new Date()): number[] => {
  const year = Number(requestedYear);
  if (requestedYear !== undefined && requestedYear !== null && requestedYear !== '' && Number.isInteger(year)) {
    return [year];
  }
  const currentYear = now.getFullYear();
  return [currentYear, currentYear + 1];
};

// L'API risponde 404 "season_not_found" per una stagione non ancora pubblicata
export const isSeasonNotFoundError = (error: any) =>
  error?.response?.status === 404 && error?.response?.data?.error_type === 'season_not_found';
