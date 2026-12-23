// backend/src/services/motogp/api.ts
import axios from 'axios';
import { Category } from '@prisma/client';

// API ufficiale della MotoGP: le chiamate condivise da piloti, calendario e risultati
export const motogpHttp = axios.create({
  baseURL: 'https://api.pulselive.motogp.com/motogp/v1',
  timeout: 15000,
  headers: {
    'Accept': 'application/json',
    'User-Agent': 'FantaMotoGP/1.0'
  }
});

export const CATEGORY_MAPPING: Record<string, Category> = {
  'e8c110ad-64aa-4e8e-8a86-f2f152f6a942': Category.MOTOGP,
  '549640b8-fd9c-4245-acfd-60e4bc38b25c': Category.MOTO2,
  '954f7e65-2ef2-4423-b949-4961cc603e45': Category.MOTO3
};

export function getApiCategoryId(category: Category): string | undefined {
  return Object.keys(CATEGORY_MAPPING).find(key => CATEGORY_MAPPING[key] === category);
}

export async function getAllApiSessions(eventUuid: string, categoryUuid: string): Promise<any[]> {
  const resultsApiEventUuid = await getResultsApiEventUuid(eventUuid);
  const response = await motogpHttp.get(`/results/sessions?eventUuid=${resultsApiEventUuid}&categoryUuid=${categoryUuid}`);
  return response.data;
}

export async function findApiSession(eventUuid: string, categoryUuid: string, filter: (s: any) => boolean): Promise<any | null> {
  const sessions = await getAllApiSessions(eventUuid, categoryUuid);
  return sessions.find(filter) || null;
}

export async function getResultsApiEventUuid(apiEventId: string): Promise<string> {
  try {
    const response = await motogpHttp.get(`/events/${apiEventId}`);

    if (response.data && response.data['results-api-event-uuid']) {
      return response.data['results-api-event-uuid'];
    }

    return apiEventId;
  } catch (error) {
    console.warn(`[API] Impossibile recuperare i dettagli dell'evento (ID: ${apiEventId}). Uso l'ID base.`, error);
    return apiEventId;
  }
}

export async function fetchSessionResults(sessionId: string): Promise<any[] | null> {
  return (await fetchClassification(sessionId))?.classification ?? null;
}

// Classifica ufficiale con i record della sessione (giro più veloce, record della pista)
export async function fetchClassification(sessionId: string): Promise<{ classification: any[]; records: any[] } | null> {
  try {
    const response = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${sessionId}&test=false`);
    const classification = response.data?.classification;
    return classification ? { classification, records: response.data?.records ?? [] } : null;
  } catch (error) {
    console.error(`Errore nel fetch dei risultati per la sessione ${sessionId}`, error);
    return null;
  }
}
