// backend/src/services/motogp/saveResults.ts
import { Category, SessionType } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { NOT_CLASSIFIED_POSITION_BASE } from '../resultPositions';
import { buildSessionReport, DetailSession, resultDetails } from '../sessionDetails';
import { fetchAndCreateRider } from './riders';

// Pesi per l'ordinamento dei piloti non classificati
const statusWeight: Record<string, number> = {
  'FINISHED': 0,
  'INSTND': 0,
  'OUTSTND': 1,           // Ritirato a gara in corso
  "NOTONRESTARTGRID": 2,  // Non presentatosi in griglia alla ripartenza
  "NOTSTARTED": 3,        // DNS / Non partito
  "NOTFINISHFIRST": 4,     // Primo giro non completato
  'DNS': 5,
  'DSQ': 6
};

export function mergeQualifyingResults(q2Results: any[], q1Results: any[]): any[] {
  const q2RiderIds = new Set(q2Results.map((r: any) => r.rider.riders_api_uuid));
  const q1RidersToAppend = q1Results.filter((r: any) => !q2RiderIds.has(r.rider.riders_api_uuid));
  const lastQ2Position = q2Results.length;

  const finalQ1Riders = q1RidersToAppend.map((rider: any, index: number) => ({
      ...rider,
      position: lastQ2Position + index + 1,
  }));

  return [...q2Results, ...finalQ1Riders];
}

// --- 🔴 METODO AGGIORNATO CON L'ALGORITMO E IL FIX DELLE POSIZIONI ---
export async function saveRaceResults(raceId: string, category: Category, classification: any[], session: SessionType) {
  // 1. Ordiniamo la classificazione in base all'algoritmo discusso
  const sortedClassification = classification.sort((a: any, b: any) => {
    if (a.position !== null && b.position !== null) return a.position - b.position;
    if (a.position !== null && b.position === null) return -1;
    if (a.position === null && b.position !== null) return 1;

    // Se entrambi sono a position null, si guarda ai giri
    if (a.total_laps !== b.total_laps) {
      return (b.total_laps || 0) - (a.total_laps || 0); // Ordine decrescente
    }

    // Se i giri sono uguali, usiamo i pesi degli status
    const weightA = statusWeight[a.status] || 99;
    const weightB = statusWeight[b.status] || 99;

    return weightA - weightB;
  });

  // 2. Iteriamo e salviamo nel DB
  for (let i = 0; i < sortedClassification.length; i++) {
    const result = sortedClassification[i];

    // TRUCCHETTO: se la posizione è null (non classificato), diamo una posizione progressiva fittizia (100+)
    // per permettere al DB di rispettare l'ordinamento calcolato con l'algoritmo.
    const finalPosition = result.position !== null ? result.position : (NOT_CLASSIFIED_POSITION_BASE + i);

    let rider = await prisma.rider.findUnique({ where: { apiRiderId: result.rider.riders_api_uuid } });

    if (!rider) {
      rider = await fetchAndCreateRider(result.rider.riders_api_uuid, category);
      if (!rider) {
          console.warn(`[SAVE RESULTS] ⚠️ Impossibile trovare o creare il pilota ${result.rider.full_name}. Risultato saltato.`);
          continue;
      }
    }

    // Mappiamo correttamente i nuovi status in formato enum prisma
    let status: 'FINISHED' | 'DNF' | 'DNS' | 'DSQ' = 'FINISHED';
    if (['OUTSTND', 'DNF', 'NOTFINISHFIRST'].includes(result.status)) {
      status = 'DNF';
    } else if (['DNS', 'NOTSTARTED', 'NOTONRESTARTGRID'].includes(result.status)) {
      status = 'DNS';
    } else if (result.status === 'DSQ') {
      status = 'DSQ';
    } else if (!result.position) {
      status = 'DNF'; // Fallback per sicurezza
    }

    const dataToSave = {
      // Come correva in questa gara: la categoria è quella della sessione importata
      category,
      team: result.team_name || rider.team,
      number: result.rider?.number ?? rider.number,
      position: finalPosition, // Usiamo la posizione calcolata!
      // Distacchi e velocità della classifica ufficiale; la pole è il 1° della qualifica
      ...resultDetails(result, session as DetailSession),
      polePosition: session === SessionType.QUALIFYING && finalPosition === 1,
      points: result.points || 0,
      status,
      time: result.time || null,
      totalLaps: result.total_laps || null,
      bestLap: result.best_lap || null,
    };

    await prisma.raceResult.upsert({
      where: { raceId_riderId_session: { raceId, riderId: rider.id, session } },
      update: dataToSave,
      create: {
        session,
        ...dataToSave,
        race: { connect: { id: raceId } },
        rider: { connect: { id: rider.id } }
      },
    });
  }

  // Se la sessione era stata segnata come annullata ma ora ha una classifica, l'annullamento non vale più
  if (sortedClassification.length > 0) {
    await prisma.raceCancellation.deleteMany({ where: { raceId, category, session } });
  }
}

// Condizioni, giro più veloce e record della pista di una sessione; il giro più veloce di gara
// e Sprint si segna anche sul risultato del pilota. Non blocca mai il salvataggio dei risultati.
export async function saveSessionReport(raceId: string, category: Category, sessionType: SessionType, apiSession: any, records: unknown) {
  try {
    const { fastestLapRiderApiId, ...report } = buildSessionReport(apiSession, records);
    const fastestRider = fastestLapRiderApiId
      ? await prisma.rider.findUnique({ where: { apiRiderId: fastestLapRiderApiId }, select: { id: true } })
      : null;
    const data = { ...report, fastestLapRiderId: fastestRider?.id ?? null };

    await prisma.sessionReport.upsert({
      where: { raceId_category_session: { raceId, category, session: sessionType } },
      update: data,
      create: { raceId, category, session: sessionType, ...data },
    });

    if (sessionType === SessionType.RACE || sessionType === SessionType.SPRINT) {
      await prisma.raceResult.updateMany({ where: { raceId, category, session: sessionType }, data: { fastestLap: false } });
      if (fastestRider) {
        await prisma.raceResult.updateMany({ where: { raceId, session: sessionType, riderId: fastestRider.id }, data: { fastestLap: true } });
      }
    }
  } catch (error) {
    console.error(`[WARN] Report ${sessionType} - ${category} non salvato per la gara ${raceId}:`, error);
  }
}

export async function markSessionCancelled(raceId: string, category: Category, session: SessionType) {
  await prisma.raceCancellation.upsert({
    where: { raceId_category_session: { raceId, category, session } },
    update: {},
    create: { raceId, category, session },
  });
  console.log(`[CANCELLED] Sessione ${session} - ${category} annullata per la gara ${raceId}.`);
}
