// backend/src/services/teamScores.ts
import { Category, SessionType } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { missingRiderScores, PENALTY_PREDICTION } from './missingRiders';
import { buildRaceScoringPlan, RaceScoringPlan } from './raceCancellationService';
import { toPublicPosition } from './resultPositions';

// Punteggi dei team per una gara: gara principale e Sprint si calcolano insieme
export async function calculateTeamScores(raceId: string, session: SessionType): Promise<RaceScoringPlan | null> {
  if (session !== SessionType.RACE) {
    console.log(`-- Il calcolo dei punteggi per la sessione ${session} verrà eseguito insieme a quello della gara principale. --`);
    return null;
  }

  console.log(`-- Inizio calcolo punteggi combinato (Gara + Sprint) per la gara ${raceId} --`);
  try {
    const scoredRace = await prisma.race.findUnique({ where: { id: raceId }, select: { season: true } });
    if (!scoredRace) {
      console.log(`Gara ${raceId} non trovata: calcolo punteggi saltato.`);
      return null;
    }

    const allSessionResults = await prisma.raceResult.findMany({
      where: { raceId, session: { in: ['RACE', 'SPRINT'] } },
      include: { rider: true },
    });

    const raceCancellations = await prisma.raceCancellation.findMany({
      where: { raceId, session: SessionType.RACE },
      select: { category: true },
    });
    const plan = buildRaceScoringPlan(
      allSessionResults.filter(result => result.session === 'RACE').map(result => result.category),
      raceCancellations.map(cancellation => cancellation.category)
    );

    if (plan.status === 'PENDING') {
      console.log(`Classifica gara mancante per ${plan.pendingCategories.join(', ')} (gara ${raceId}). Calcolo rimandato.`);
      return plan;
    }

    if (plan.status === 'ANNULLED') {
      const { count } = await prisma.teamScore.deleteMany({ where: { raceId } });
      console.log(`🚫 Gara annullata in tutte le categorie (gara ${raceId}): giornata annullata, ${count} punteggi rimossi.`);
      return plan;
    }

    const cancellationNote = plan.cancelledCategories.length > 0
      ? `Gara ${plan.cancelledCategories.join(', ')} annullata: categoria esclusa dal punteggio.`
      : null;

    const raceResultsMap = new Map<string, { position: number | null, status: string }>();
    const sprintResultsMap = new Map<string, { position: number | null, status: string }>();
    const maxPositions: Record<string, { race: number, sprint: number }> = {
      MOTOGP: { race: 0, sprint: 0 },
      MOTO2: { race: 0, sprint: 0 },
      MOTO3: { race: 0, sprint: 0 },
    };

    allSessionResults.forEach(result => {
      // Classifica a cui appartiene il risultato (es. un pilota Moto2 che sostituisce in MotoGP
      // conta nella classifica MotoGP), non la categoria attuale della scheda
      const category = result.category;

      // TRUCCHETTO INVERSO: Per il calcolo base del FantaMotoGP, trattiamo le posizioni > 100 come DNF/null
      const effectivePosition = toPublicPosition(result.position);

      if (result.session === 'RACE') {
        raceResultsMap.set(result.riderId, { position: effectivePosition, status: result.status });
        if (effectivePosition) maxPositions[category].race = Math.max(maxPositions[category].race, effectivePosition);
      } else if (result.session === 'SPRINT') {
        sprintResultsMap.set(result.riderId, { position: effectivePosition, status: result.status });
        if (effectivePosition) maxPositions[category].sprint = Math.max(maxPositions[category].sprint, effectivePosition);
      }
    });

    // Bonus Qualifiche
    const qualifyingResults = await prisma.raceResult.findMany({
        where: { raceId, session: 'QUALIFYING', position: { in: [1, 2, 3] } },
        select: { riderId: true, position: true }
    });

    const qualifyingBonusMap = new Map<string, number>();
    qualifyingResults.forEach(result => {
        if (result.position === 1) qualifyingBonusMap.set(result.riderId, -5);
        if (result.position === 2) qualifyingBonusMap.set(result.riderId, -3);
        if (result.position === 3) qualifyingBonusMap.set(result.riderId, -2);
    });

    // NUOVO: Bonus Sprint per MotoGP (solo top 10)
    const sprintBonusMap = new Map<string, number>();
    const sprintBonusPoints = [-10, -9, -8, -7, -6, -5, -4, -3, -2, -1]; // Dal 1° al 10°

    // Filtra solo i piloti MotoGP per la Sprint
    const motogpSprintResults = await prisma.raceResult.findMany({
      where: {
        raceId,
        session: 'SPRINT',
        position: { lte: 10, gte: 1 },
        category: 'MOTOGP'
      },
      select: { riderId: true, position: true },
      orderBy: { position: 'asc' }
    });

    motogpSprintResults.forEach(result => {
      if (result.position && result.position <= 10) {
        sprintBonusMap.set(result.riderId, sprintBonusPoints[result.position - 1]);
      }
    });

    const teamsInRace = await prisma.team.findMany({
        include: {
            riders: { include: { rider: true } },
            lineups: {
                where: { raceId },
                include: { lineupRiders: { include: { rider: true } } }
            }
        }
    });

    for (const team of teamsInRace) {
      let lineupToUse = team.lineups[0];
      let calculationNotes = null;

      if (!lineupToUse) {
          // Solo formazioni della stessa stagione: quelle della stagione prima usano la rosa vecchia
          const lastValidLineup = await prisma.raceLineup.findFirst({
              where: { teamId: team.id, race: { season: scoredRace.season } },
              orderBy: { createdAt: 'desc' },
              include: { lineupRiders: { include: { rider: true } } }
          });

          if (lastValidLineup) {
              // Crea una nuova lineup di fallback per la gara corrente
              const createdLineup = await prisma.raceLineup.create({
                  data: {
                      teamId: team.id,
                      raceId: raceId,
                      isFallback: true,
                      lineupRiders: {
                          create: lastValidLineup.lineupRiders.map(lr => ({
                              riderId: lr.riderId,
                              predictedPosition: lr.predictedPosition
                          }))
                      }
                  },
                  include: { lineupRiders: { include: { rider: true } } }
              });
              lineupToUse = createdLineup;
              calculationNotes = `Calcolato usando lo schieramento della gara precedente (fallback).`;
          } else {
              const penaltyRiders = ['MOTOGP', 'MOTO2', 'MOTO3'].flatMap(category =>
                  team.riders
                      .filter(r => r.rider.category === category)
                      .sort((a, b) => a.rider.value - b.rider.value)
                      .slice(0, 2)
              );

              lineupToUse = {
                  lineupRiders: penaltyRiders.map(tr => ({
                      rider: tr.rider,
                      predictedPosition: PENALTY_PREDICTION
                  }))
              } as any;
              calculationNotes = `Nessuno schieramento trovato, applicata penalità massima (fallback).`;
          }
      }

      let totalTeamPoints = 0;
      const riderScores: any[] = [];

      for (const lineupRider of lineupToUse.lineupRiders) {
        const rider = lineupRider.rider;
        const predictedPosition = lineupRider.predictedPosition;
        const raceResult = raceResultsMap.get(rider.id);
        const sprintResult = sprintResultsMap.get(rider.id);
        // Slot della formazione: la categoria del pilota in rosa
        const riderCategory: Category = rider.category;

        // Categoria con gara annullata: il pilota resta nel dettaglio ma non concorre al totale
        if (!plan.scorableCategories.includes(riderCategory)) {
          riderScores.push({
            rider: rider.name,
            riderCategory,
            points: 0,
            predicted: predictedPosition,
            actual: null,
            sprintPosition: null,
            base: 0,
            predictionMalus: 0,
            qualifyingBonus: 0,
            sprintBonus: 0,
            excluded: true,
            details: { raceBase: 0, raceMalus: 0 },
          });
          continue;
        }

        // Calcolo punti base (solo dalla gara principale)
        const raceBasePoints = raceResult?.position ?? (maxPositions[riderCategory].race + 1);

        // Calcolo malus previsione (solo per la gara principale)
        const racePredictionMalus = Math.abs(predictedPosition - raceBasePoints);

        // Bonus qualifiche
        const qualifyingBonus = qualifyingBonusMap.get(rider.id) || 0;

        // NUOVO: Bonus Sprint (solo per piloti MotoGP)
        // Solo a chi è schierato come pilota MotoGP (non a un pilota Moto2 che sostituisce in MotoGP)
        const sprintBonus = riderCategory === Category.MOTOGP ? (sprintBonusMap.get(rider.id) || 0) : 0;

        // Calcolo totale punti pilota
        const pilotTotalPoints = raceBasePoints + racePredictionMalus + qualifyingBonus + sprintBonus;
        totalTeamPoints += pilotTotalPoints;

        riderScores.push({
          rider: rider.name,
          riderCategory,
          points: pilotTotalPoints,
          predicted: predictedPosition,
          actual: raceResult?.position ?? raceResult?.status,
          sprintPosition: sprintResult?.position ?? sprintResult?.status,
          base: raceBasePoints,
          predictionMalus: racePredictionMalus,
          qualifyingBonus,
          sprintBonus,
          details: {
            raceBase: raceBasePoints,
            raceMalus: racePredictionMalus,
          }
        });
      }

      // Slot senza pilota: vince chi fa meno punti, quindi vanno penalizzati e non lasciati a 0
      const missingScores = missingRiderScores(
        lineupToUse.lineupRiders.map(lineupRider => lineupRider.rider.category),
        plan.scorableCategories,
        Object.fromEntries(Object.entries(maxPositions).map(([category, max]) => [category, max.race]))
      );
      for (const missing of missingScores) {
        totalTeamPoints += missing.points;
        riderScores.push(missing);
      }
      const missingNote = missingScores.length > 0
        ? `Slot senza pilota: ${missingScores.length}, contati come non classificati.`
        : null;

      const notes = [calculationNotes, missingNote, cancellationNote].filter(Boolean).join(' ') || null;

      await prisma.teamScore.upsert({
        where: { teamId_raceId_session: { teamId: team.id, raceId, session: SessionType.RACE } },
        update: { totalPoints: totalTeamPoints, calculatedAt: new Date(), riderScores: riderScores as any, notes },
        create: { teamId: team.id, raceId, session: SessionType.RACE, totalPoints: totalTeamPoints, riderScores: riderScores as any, notes }
      });

      await prisma.teamScore.deleteMany({
        where: { teamId: team.id, raceId, session: SessionType.SPRINT }
      });

      console.log(`Team ${team.name}: ${totalTeamPoints} punti (combinato). Note: ${notes || 'Schieramento regolare'}`);
      console.log(`  - Bonus Sprint applicati: ${[...sprintBonusMap.entries()].filter(([rid]) =>
        lineupToUse.lineupRiders.some((lr: any) => lr.rider.id === rid)
      ).map(([_, bonus]) => bonus).join(', ') || 'nessuno'}`);
    }
    return plan;
  } catch (error) {
    console.error(`Errore nel calcolo dei punteggi combinati per la gara ${raceId}:`, error);
    return null;
  }
}
