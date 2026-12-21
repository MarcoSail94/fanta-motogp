// Scelta delle sessioni Q1 e Q2 della gara tra quelle dell'API dei risultati.
// Dal 2027 il venerdì c'è anche la Sprint Qualifying: se l'API la espone come una
// qualifica numerata, Q1 e Q2 della gara sono le ultime del weekend (sabato).

export interface ApiQualifyingSession {
  type: string;
  number?: number | null;
  date?: string | null;
}

const isSprintQualifying = (session: ApiQualifyingSession) => /^(SPQ|SQ)/i.test(session.type);

const sessionTime = (session: ApiQualifyingSession) => new Date(session.date ?? 0).getTime();

const latestByDate = <T extends ApiQualifyingSession>(sessions: T[]): T | undefined =>
  [...sessions].sort((a, b) => sessionTime(b) - sessionTime(a))[0];

const pickQualifying = <T extends ApiQualifyingSession>(sessions: readonly T[], number: 1 | 2) =>
  latestByDate(
    sessions.filter(session =>
      !isSprintQualifying(session) &&
      (session.type === `Q${number}` || (session.type === 'Q' && session.number === number))
    )
  );

export const pickQualifyingSessions = <T extends ApiQualifyingSession>(sessions: readonly T[]) => ({
  q1: pickQualifying(sessions, 1),
  q2: pickQualifying(sessions, 2),
});

// Sprint Qualifying del venerdì: con un codice proprio, oppure la prima di due qualifiche numerate 1
export const pickSprintQualifyingSession = <T extends ApiQualifyingSession>(sessions: readonly T[]): T | undefined => {
  const dedicated = sessions.filter(isSprintQualifying);
  if (dedicated.length > 0) return latestByDate(dedicated);

  const numberedFirst = sessions
    .filter(session => session.type === 'Q' && session.number === 1)
    .sort((a, b) => sessionTime(a) - sessionTime(b));
  return numberedFirst.length > 1 ? numberedFirst[0] : undefined;
};
