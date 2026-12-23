// backend/src/services/motogp/syncRace.ts
import axios from 'axios';
import { SessionType } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { pickQualifyingSessions, pickSprintQualifyingSession } from '../qualifyingSessions';
import { pickApiSession } from '../raceCancellationService';
import { calculateTeamScores } from '../teamScores';
import { CATEGORY_MAPPING, fetchSessionResults, getResultsApiEventUuid, motogpHttp } from './api';
import { markSessionCancelled, saveRaceResults, saveSessionReport } from './saveResults';

// Tutte le sessioni e le categorie di una gara in una chiamata sola, poi i punteggi: per l'uso manuale e gli script
export async function syncRaceResults(raceId: string) {
  try {
    const race = await prisma.race.findUnique({ where: { id: raceId } });
    if (!race || !race.apiEventId) throw new Error('Gara non trovata o mancano dati API');

    const resultsApiEventUuid = await getResultsApiEventUuid(race.apiEventId);

    let allCategoriesRaceFinished = true;

    for (const [categoryId, category] of Object.entries(CATEGORY_MAPPING)) {
      try {
        const sessionsResponse = await motogpHttp.get(`/results/sessions?eventUuid=${resultsApiEventUuid}&categoryUuid=${categoryId}`);
        const sessions = sessionsResponse.data;

        // --- LOGICA E LOGS PER LE SESSIONI MULTIPLE (BANDIERA ROSSA) ---
        const racSessions: any[] = sessions.filter((s: any) => s.type === 'RAC');
        console.log(`\n[DEBUG - ${category}] Trovate ${racSessions.length} sessioni RAC. Dettagli:`,
          racSessions.map((s: any) => ({ id: s.id, number: s.number, status: s.status }))
        );

        const sprSessions: any[] = sessions.filter((s: any) => s.type === 'SPR');
        if (sprSessions.length > 0) {
          console.log(`[DEBUG - ${category}] Trovate ${sprSessions.length} sessioni SPR. Dettagli:`,
            sprSessions.map((s: any) => ({ id: s.id, number: s.number, status: s.status }))
          );
        }

        // Prendiamo quella con il numero più alto (o l'ultima conclusa se quella è annullata)
        const raceSession = pickApiSession(racSessions);
        const sprintSession = pickApiSession(sprSessions);

        if (raceSession) {
           console.log(`[DEBUG - ${category}] 🎯 RAC Selezionata: number ${raceSession.number}, status: ${raceSession.status}`);
        }
        if (sprintSession) {
           console.log(`[DEBUG - ${category}] 🎯 SPR Selezionata: number ${sprintSession.number}, status: ${sprintSession.status}`);
        }
        console.log('--------------------------------------------------');

        const { q1: q1Session, q2: q2Session } = pickQualifyingSessions<any>(sessions);
        const fp1Session = sessions.find((s: any) => (s.type === 'FP' && s.number === 1) || s.type === 'FP1');
        const fp2Session = sessions.find((s: any) => (s.type === 'FP' && s.number === 2) || s.type === 'FP2');
        const fp3Session = sessions.find((s: any) => (s.type === 'FP' && s.number === 3) || s.type === 'FP3');
        const prSession = sessions.find((s: any) => s.type === 'PR');
        const sprintQualifyingSession = pickSprintQualifyingSession<any>(sessions);

        // Controlla se la gara principale di questa categoria è finita (o annullata)
        if (!raceSession || (raceSession.status !== 'FINISHED' && raceSession.status !== 'CANCELLED')) {
          allCategoriesRaceFinished = false;
        }

        if (raceSession?.status === 'CANCELLED') {
          await markSessionCancelled(raceId, category, SessionType.RACE);
        }
        if (sprintSession?.status === 'CANCELLED') {
          await markSessionCancelled(raceId, category, SessionType.SPRINT);
        }

        // Salva i risultati solo per le sessioni terminate
        if (raceSession && raceSession.status === 'FINISHED') {
          const resultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${raceSession.id}&test=false`);
          if (resultsResponse.data?.classification) {
            await saveRaceResults(raceId, category, resultsResponse.data.classification, SessionType.RACE);
            await saveSessionReport(raceId, category, SessionType.RACE, raceSession, resultsResponse.data.records);
          }
        }
        if (sprintSession && sprintSession.status === 'FINISHED') {
          const resultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${sprintSession.id}&test=false`);
          if (resultsResponse.data?.classification) {
            await saveRaceResults(raceId, category, resultsResponse.data.classification, SessionType.SPRINT);
            await saveSessionReport(raceId, category, SessionType.SPRINT, sprintSession, resultsResponse.data.records);
          }
        }
        if (fp1Session && fp1Session.status === 'FINISHED') {
          const resultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${fp1Session.id}&test=false`);
          if (resultsResponse.data?.classification) {
              await saveRaceResults(raceId, category, resultsResponse.data.classification, SessionType.FP1);
          }
        }
        if (fp2Session && fp2Session.status === 'FINISHED') {
          const resultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${fp2Session.id}&test=false`);
          if (resultsResponse.data?.classification) {
              await saveRaceResults(raceId, category, resultsResponse.data.classification, SessionType.FP2);
          }
        }
        // Sessioni del format 2027: solo informative, non entrano nel punteggio
        for (const [extraSession, sessionType] of [
          [fp3Session, SessionType.FP3],
          [sprintQualifyingSession, SessionType.SPRINT_QUALIFYING],
        ] as const) {
          if (extraSession?.status === 'FINISHED') {
            const extraResults = await fetchSessionResults(extraSession.id);
            if (extraResults) await saveRaceResults(raceId, category, extraResults, sessionType);
          }
        }
        if (prSession && prSession.status === 'FINISHED') {
          const resultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${prSession.id}&test=false`);
          if (resultsResponse.data?.classification) {
              await saveRaceResults(raceId, category, resultsResponse.data.classification, SessionType.PR);
          }
        }

        if (q2Session && q2Session.status === 'FINISHED') {
          const q2ResultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${q2Session.id}&test=false`);
          if (q2ResultsResponse.data?.classification) {
            let finalClassification = q2ResultsResponse.data.classification;

            if (q1Session && q1Session.status === 'FINISHED') {
              const q1ResultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${q1Session.id}&test=false`);
              if (q1ResultsResponse.data?.classification) {
                const q1Results = q1ResultsResponse.data.classification;
                const q2RiderIds = new Set(finalClassification.map((r: any) => r.rider.riders_api_uuid));
                const q1RidersToAppend = q1Results.filter((r: any) => !q2RiderIds.has(r.rider.riders_api_uuid));
                const lastQ2Position = finalClassification.length;
                const adjustedQ1Riders = q1RidersToAppend.map((rider: any, index: number) => ({
                    ...rider,
                    position: lastQ2Position + index + 1,
                }));
                finalClassification = [...finalClassification, ...adjustedQ1Riders];
              }
            }
            await saveRaceResults(raceId, category, finalClassification, SessionType.QUALIFYING);
            await saveSessionReport(raceId, category, SessionType.QUALIFYING, q2Session, q2ResultsResponse.data.records);
          }
        }
      } catch (error) {
        console.error(`Errore sync risultati per ${category}:`, error);
      }
    }

    if (allCategoriesRaceFinished) {
      console.log(`🏁 Tutte le gare principali per ${race.name} sono terminate o annullate. Avvio calcolo punteggi...`);
      await calculateTeamScores(raceId, SessionType.RACE);
      if (race.sprintDate) {
        await calculateTeamScores(raceId, SessionType.SPRINT);
      }
    } else {
      console.log(`⏳ In attesa del completamento di tutte le gare principali per ${race.name}. Calcolo punteggi rimandato.`);
    }

    console.log(`✅ Sincronizzazione per ${race.name} completata.`);
    return { success: true, message: 'Sincronizzazione risultati completata.' };

  } catch (error) {
    console.error(`❌ Errore critico durante la sincronizzazione dei risultati per la gara ${raceId}:`, error);
    throw error;
  }
}
