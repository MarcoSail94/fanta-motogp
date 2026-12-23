// backend/src/services/motogp/syncSession.ts
import { Category, Race, SessionType } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { pickQualifyingSessions, pickSprintQualifyingSession } from '../qualifyingSessions';
import { pickApiSession } from '../raceCancellationService';
import { fetchClassification, fetchSessionResults, findApiSession, getAllApiSessions, getApiCategoryId } from './api';
import { markSessionCancelled, mergeQualifyingResults, saveRaceResults, saveSessionReport } from './saveResults';

// Una sola categoria e una sola sessione: è l'unità di lavoro dei processi a matrice, che girano in parallelo
export async function syncSession(raceId: string, category: Category, sessionType: SessionType): Promise<boolean> {
  const alreadyExists = await sessionHasResults(raceId, category, sessionType);

  if (alreadyExists) {
    console.log(`✅ [SKIP] ${category} - ${sessionType} già sincronizzata.`);
    return true;
  }

  console.log(`🔄 [SYNC] Sincronizzazione ${category} - ${sessionType}...`);

  if (sessionType === SessionType.QUALIFYING) {
    return syncQualifyingResults(raceId, category);
  }
  if (sessionType === SessionType.RACE || sessionType === SessionType.SPRINT) {
    return syncRaceOrSprint(raceId, category, sessionType);
  }
  if (sessionType === SessionType.SPRINT_QUALIFYING) {
    return syncSprintQualifying(raceId, category);
  }
  if (sessionType.startsWith('FP') || sessionType === 'PR') {
    return syncPractice(raceId, category, sessionType as 'FP1' | 'FP2' | 'FP3' | 'PR');
  }

  console.warn(`[SKIP] Tipo di sessione non gestito: ${sessionType}`);
  return false;
}

async function sessionHasResults(
  raceId: string,
  category: Category,
  sessionType: SessionType
): Promise<boolean> {
  const count = await prisma.raceResult.count({
    where: {
      raceId,
      session: sessionType,
      category
    }
  });
  return count > 0;
}

async function findRace(raceId: string): Promise<Race | null> {
  const race = await prisma.race.findUnique({ where: { id: raceId } });
  if (!race || !race.apiEventId) {
      console.error(`[HELPER] Gara non trovata o senza apiEventId: ${raceId}`);
      return null;
  }
  return race;
}

async function syncRaceOrSprint(raceId: string, category: Category, sessionType: 'RACE' | 'SPRINT'): Promise<boolean> {
  const race = await findRace(raceId);
  if (!race) return false;

  const categoryId = getApiCategoryId(category);
  if (!categoryId) return false;

  try {
      const apiSessionType = sessionType.slice(0, 3); // "RAC" o "SPR"

      // Recuperiamo tutte le sessioni
      const allSessions = await getAllApiSessions(race.apiEventId!, categoryId);

      // Estrai le sessioni del tipo richiesto
      const targetSessions = allSessions.filter((s: any) => s.type === apiSessionType);

      console.log(`\n[DEBUG - syncRaceOrSprint] Evento: ${race.name} | Categoria: ${category} | Tipo: ${apiSessionType}`);
      console.log(`[DEBUG - syncRaceOrSprint] Trovate ${targetSessions.length} sessioni. Dettagli:`,
           targetSessions.map((s: any) => ({ number: s.number, status: s.status }))
      );

      // Prendi quella con il 'number' più alto (o l'ultima conclusa se quella è annullata)
      const session = pickApiSession(targetSessions);

      if (session) {
           console.log(`[DEBUG - syncRaceOrSprint] 🎯 Selezionata sessione con number ${session.number} e status ${session.status}\n`);
      }

      return await processAndSaveSessionResults(race, category, sessionType, session);
  } catch (error) {
      console.error(`[FAIL] Errore sync di ${race.name} - ${category} - ${sessionType}:`, error);
      return false;
  }
}

async function syncSprintQualifying(raceId: string, category: Category): Promise<boolean> {
  const race = await findRace(raceId);
  const categoryId = getApiCategoryId(category);
  if (!race || !categoryId) return false;

  try {
    const allSessions = await getAllApiSessions(race.apiEventId!, categoryId);
    const session = pickSprintQualifyingSession<any>(allSessions);
    return await processAndSaveSessionResults(race, category, SessionType.SPRINT_QUALIFYING, session);
  } catch (error) {
    console.error(`[FAIL] Errore sync Sprint Qualifying di ${race.name} - ${category}:`, error);
    return false;
  }
}

async function syncPractice(raceId: string, category: Category, sessionType: 'FP1' | 'FP2' | 'FP3' | 'PR'): Promise<boolean> {
  const race = await findRace(raceId);
  if (!race) return false;

  const categoryId = getApiCategoryId(category);
  if (!categoryId) return false;

  try {
      const sessionNumber = parseInt(sessionType.replace(/[^0-9]/g, ''), 10) || null;
      const type = sessionType.replace(/[0-9]/g, '');

      const session = await findApiSession (
          race.apiEventId!,
          categoryId,
          s => s.type === sessionType || (s.type === type && s.number === sessionNumber)
      );

      return await processAndSaveSessionResults(race, category, sessionType, session);
  } catch (error) {
      console.error(`[FAIL] Errore sync di ${race.name} - ${category} - ${sessionType}:`, error);
      return false;
  }
}

async function syncQualifyingResults(raceId: string, category: Category): Promise<boolean> {
  const race = await findRace(raceId);
  const categoryId = getApiCategoryId(category);
  if (!race || !categoryId) return false;

  try {
      const allSessions = await getAllApiSessions(race.apiEventId!, categoryId);
      const { q1: q1Session, q2: q2Session } = pickQualifyingSessions<any>(allSessions);

      if (q2Session?.status === 'CANCELLED') {
          await markSessionCancelled(raceId, category, SessionType.QUALIFYING);
          return true;
      }

      if (q1Session?.status !== 'FINISHED' || q2Session?.status !== 'FINISHED') {
          console.log(`[WAIT] Qualifiche per ${race.name} - ${category} non ancora concluse.`);
          return false;
      }

      const q2Data = await fetchClassification(q2Session.id);
      const q2Results = q2Data?.classification ?? null;
      const q1Results = await fetchSessionResults(q1Session.id);

      if (!q2Results || !q1Results) {
          console.log(`[FAIL] Dati di qualifica mancanti per ${race.name} - ${category}.`);
          return false;
      }

      const finalClassification = mergeQualifyingResults(q2Results, q1Results);

      await saveRaceResults(raceId, category, finalClassification, SessionType.QUALIFYING);
      await saveSessionReport(raceId, category, SessionType.QUALIFYING, q2Session, q2Data?.records);
      console.log(`[OK] Risultati qualifiche (Q1+Q2) salvati per ${race.name} - ${category}`);
      return true;
  } catch (error) {
      console.error(`[FAIL] Errore sync qualifiche per ${race.name} - ${category}:`, error);
      return false;
  }
}

async function processAndSaveSessionResults(race: Race, category: Category, sessionType: SessionType, session: any): Promise<boolean> {
  if (!session) {
    console.log(`[INFO] Sessione ${sessionType} per ${race.name} - ${category} non trovata.`);
    return false;
  }

  if (session.status === 'FINISHED') {
    const data = await fetchClassification(session.id);

    if (data) {
      await saveRaceResults(race.id, category, data.classification, sessionType);
      if (sessionType === SessionType.RACE || sessionType === SessionType.SPRINT) {
        await saveSessionReport(race.id, category, sessionType, session, data.records);
      }
      console.log(`[OK] Risultati salvati per ${race.name} - ${category} - ${sessionType}`);
      return true;
    }
  }
  // Caso 2: Sessione è una ripartenza (Gara 2, 3, ecc.) e si trova in stato NOT-STARTED
  else if (session.status === 'NOT-STARTED' && session.number > 1) {
    console.log(`[INFO] Trovata ripartenza (Gara ${session.number}) per ${race.name} in stato NOT-STARTED. Tento il fetch dei risultati...`);
    const data = await fetchClassification(session.id);

    if (data) {
      await saveRaceResults(race.id, category, data.classification, sessionType);
      if (sessionType === SessionType.RACE || sessionType === SessionType.SPRINT) {
        await saveSessionReport(race.id, category, sessionType, session, data.records);
      }
      console.log(`[OK] Risultati salvati per Gara ${session.number} di ${race.name} - ${category} - ${sessionType}`);
      return true;
    } else {
       console.log(`[INFO] Gara ${session.number} non ha ancora risultati disponibili nel sistema (Stato: ${session.status}).`);
    }
  }
  // Caso 3: Sessione annullata dall'organizzazione (es. maltempo)
  else if (session.status === 'CANCELLED') {
    await markSessionCancelled(race.id, category, sessionType);
    return true;
  }
  // Nessun caso soddisfatto (es. LIVE o NOT-STARTED ma è la Gara 1)
  else {
    console.log(`[INFO] Sessione ${sessionType} per ${race.name} - ${category} non elaborabile (Stato: ${session.status}, Numero: ${session.number || 'N/A'}).`);
  }
  return false;
}
