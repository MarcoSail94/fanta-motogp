import type { SessionType } from '../types';

export type RaceSession = 'race' | 'sprint' | 'qualifying' | 'fp1' | 'fp2' | 'fp3' | 'pr' | 'spq';
export type PracticeSession = 'fp1' | 'fp2' | 'fp3' | 'pr' | 'spq';

// Dal 2027 il weekend ha FP3 e Sprint Qualifying al posto della Practice (PR)
export const FORMAT_2027_SEASON = 2027;

export const SESSION_TYPES: Record<RaceSession, SessionType> = {
  race: 'RACE',
  sprint: 'SPRINT',
  qualifying: 'QUALIFYING',
  fp1: 'FP1',
  fp2: 'FP2',
  fp3: 'FP3',
  pr: 'PR',
  spq: 'SPRINT_QUALIFYING',
};

const PRACTICE_SESSIONS: PracticeSession[] = ['fp1', 'fp2', 'fp3', 'pr', 'spq'];
export const isPracticeSession = (session: RaceSession): session is PracticeSession =>
  (PRACTICE_SESSIONS as RaceSession[]).includes(session);

export function isRaceOrSprint(session: RaceSession) {
  return session === 'race' || session === 'sprint';
}
