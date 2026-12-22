import type { Category } from '@prisma/client';

// Posizione pronosticata d'ufficio a chi non ha una formazione
export const PENALTY_PREDICTION = 30;
export const LINEUP_SIZE = 6;
export const RIDERS_PER_CATEGORY = 2;

export interface MissingRiderScore {
  rider: string;
  riderCategory: Category;
  points: number;
  predicted: number;
  actual: null;
  sprintPosition: null;
  base: number;
  predictionMalus: number;
  qualifyingBonus: 0;
  sprintBonus: 0;
  missing: true;
  details: { raceBase: number; raceMalus: number };
}

// Punteggi degli slot rimasti senza pilota (es. rosa svuotata dall'archiviazione e mai rifatta).
// Vince chi fa meno punti: uno slot vuoto non può valere 0, conta come un pilota non classificato
// con pronostico d'ufficio. Le categorie con gara annullata non contano, come per gli altri piloti.
// Una formazione completa non si tocca: la categoria della scheda di un pilota può essere cambiata
// dopo quella gara, quindi contare i piloti per categoria darebbe slot vuoti che non ci sono.
export const missingRiderScores = (
  lineupCategories: readonly Category[],
  scorableCategories: readonly Category[],
  lastPositionByCategory: Readonly<Record<string, number>>
): MissingRiderScore[] => {
  if (lineupCategories.length >= LINEUP_SIZE) return [];

  return scorableCategories.flatMap(riderCategory => {
    const lined = lineupCategories.filter(category => category === riderCategory).length;
    const base = (lastPositionByCategory[riderCategory] ?? 0) + 1;
    const predictionMalus = Math.abs(PENALTY_PREDICTION - base);

    return Array.from({ length: Math.max(0, RIDERS_PER_CATEGORY - lined) }, () => ({
      rider: 'Slot vuoto',
      riderCategory,
      points: base + predictionMalus,
      predicted: PENALTY_PREDICTION,
      actual: null,
      sprintPosition: null,
      base,
      predictionMalus,
      qualifyingBonus: 0 as const,
      sprintBonus: 0 as const,
      missing: true as const,
      details: { raceBase: base, raceMalus: predictionMalus },
    }));
  });
};
