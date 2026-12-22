// backend/src/services/motogpApiService.ts
import axios from 'axios';
import { Category, PrismaClient, RiderType, Rider, SessionType, Race } from '@prisma/client';
import { buildRaceScoringPlan, pickApiSession, RaceScoringPlan } from './raceCancellationService';
import { NOT_CLASSIFIED_POSITION_BASE, toPublicPosition } from './resultPositions';
import { pickQualifyingSessions, pickSprintQualifyingSession } from './qualifyingSessions';
import { publishedCategoriesOf, ridersToDeactivate } from './riderRoster';
import { isSeasonNotFoundError } from './calendarSeasons';
import { buildSessionReport, DetailSession, resultDetails } from './sessionDetails';
import { missingRiderScores, PENALTY_PREDICTION } from './missingRiders';

const prisma = new PrismaClient();

interface MotoGPApiConfig {
  baseUrl: string;
  resultsApi: string;
  broadcastApi: string;
}

const config: MotoGPApiConfig = {
  baseUrl: 'https://api.pulselive.motogp.com/motogp/v1', 
  resultsApi: 'https://api.pulselive.motogp.com/motogp/v1/results',
  broadcastApi: 'https://api.pulselive.motogp.com/motogp/v1'
};

export const CATEGORY_MAPPING: Record<string, Category> = {
  'e8c110ad-64aa-4e8e-8a86-f2f152f6a942': Category.MOTOGP,
  '549640b8-fd9c-4245-acfd-60e4bc38b25c': Category.MOTO2,
  '954f7e65-2ef2-4423-b949-4961cc603e45': Category.MOTO3
};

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

const getRiderType = (apiRider: any): RiderType => {
    const careerStep = apiRider.current_career_step;
    if (!careerStep || !careerStep.type) return RiderType.TEST_RIDER;

    switch (careerStep.type.toUpperCase()) {
        case 'OFFICIAL': return RiderType.OFFICIAL;
        case 'WILDCARD': return RiderType.WILDCARD;
        case 'REPLACEMENT':
        case 'SUBSTITUTE': return RiderType.REPLACEMENT;
        case 'TEST':
        default: return RiderType.TEST_RIDER;
    }
};

const SCORING_CATEGORY_ORDER: Category[] = [Category.MOTOGP, Category.MOTO2, Category.MOTO3];

export class MotoGPApiService {
  private axiosInstance = axios.create({
    baseURL: config.baseUrl,
    timeout: 15000,
    headers: {
      'Accept': 'application/json',
      'User-Agent': 'FantaMotoGP/1.0'
    }
  });

  async syncRiders() {
    try {
      console.log('🏍️ Sincronizzazione piloti in corso...');
      const response = await this.axiosInstance.get('/riders');
      const riders = response.data;
      
      console.log(`🔎 Trovati ${riders.length} piloti totali dall'API.`);
      let syncedCount = 0;
      let skippedCount = 0;
      const apiRiderIds = new Set<string>();
      const apiCategories: Category[] = [];

      for (const apiRider of riders) {
        const riderFullName = `${apiRider.name} ${apiRider.surname}`;
        const careerStep = apiRider.current_career_step;

        if (!careerStep?.category?.legacy_id) {
          console.log(`🟡 SKIPPATO: ${riderFullName} - Nessun career step valido.`);
          skippedCount++;
          continue;
        }
        
        const category = this.mapLegacyCategory(careerStep.category.legacy_id);
        
        if (!category) {
          console.log(`🟡 SKIPPATO: ${riderFullName} - Categoria non gestita (${careerStep.category.name}).`);
          skippedCount++;
          continue;
        }

        apiRiderIds.add(apiRider.id);
        apiCategories.push(category);

        const value = this.calculateRiderValue(apiRider);
        const riderType = getRiderType(apiRider);
        const photoUrl = careerStep.pictures?.profile?.main ?? careerStep.pictures?.portrait;
        // Chi è nell'elenco della stagione è attivo (anche se era stato disattivato)
        const isActive = true;

        await prisma.rider.upsert({
          where: { apiRiderId: apiRider.id },
          update: {
            name: riderFullName,
            team: careerStep.sponsored_team,
            number: careerStep.number,
            category,
            nationality: apiRider.country.iso,
            value,
            isActive,
            photoUrl: photoUrl,
            riderType,
          },
          create: {
            name: riderFullName,
            number: careerStep.number,
            team: careerStep.sponsored_team,
            category,
            nationality: apiRider.country.iso,
            value,
            isActive,
            photoUrl: photoUrl,
            riderType,
            apiRiderId: apiRider.id,
          }
        });
        syncedCount++;
      }
      
      // Pulizia: chi non è più nell'elenco viene disattivato, mai cancellato (resta nello storico)
      const storedRiders = await prisma.rider.findMany({
        select: { id: true, apiRiderId: true, category: true, isActive: true, name: true }
      });
      const publishedCategories = publishedCategoriesOf(apiCategories);
      const toDeactivate = ridersToDeactivate(storedRiders, apiRiderIds, publishedCategories);
      if (toDeactivate.length > 0) {
        await prisma.rider.updateMany({
          where: { id: { in: toDeactivate.map(rider => rider.id) } },
          data: { isActive: false }
        });
      }
      const waiting = SCORING_CATEGORY_ORDER.filter(category => !publishedCategories.has(category));

      console.log('🎉 Sincronizzazione piloti completata!');
      console.log(`📊 Riepilogo: ${syncedCount} piloti sincronizzati, ${skippedCount} piloti scartati, ${toDeactivate.length} disattivati.`);
      if (waiting.length > 0) {
        console.log(`⏳ Elenco piloti non ancora pubblicato per: ${waiting.join(', ')}. Piloti lasciati invariati.`);
      }
      return { synced: syncedCount, skipped: skippedCount, deactivated: toDeactivate.length, waitingCategories: waiting };
    } catch (error) {
      console.error('❌ Errore sincronizzazione piloti:', error);
      throw error;
    }
  }

  // Con allowMissing una stagione non ancora pubblicata non è un errore: restituisce null
  async syncRaceCalendar(season: number = new Date().getFullYear(), { allowMissing = false } = {}): Promise<number | null> {
    try {
      console.log(`📅 Sincronizzazione calendario ${season} tramite nuova API...`);
      
      // Chiamata unica che recupera tutto il calendario con dettagli
      let response;
      try {
        response = await this.axiosInstance.get(`/events?seasonYear=${season}`);
      } catch (error) {
        if (allowMissing && isSeasonNotFoundError(error)) {
          console.log(`⏳ Calendario ${season} non ancora pubblicato dalla MotoGP.`);
          return null;
        }
        throw error;
      }
      const allEvents = response.data;

      if (!Array.isArray(allEvents)) {
          throw new Error("Formato risposta API non valido (mi aspettavo un array)");
      }

      console.log(`🔎 Trovati ${allEvents.length} eventi grezzi dall'API.`);

      let processedCount = 0;

      for (const event of allEvents) {
        // 1. Filtriamo solo i Gran Premi (Escludiamo TEST e MEDIA)
        if (event.kind !== 'GP') {
          console.log(`🟡 SKIPPATO: ${event.name} (Tipo: ${event.kind})`);
          continue;
        }

        // 2. Estrazione dati base
        const circuitName = event.circuit?.name || 'Circuito Sconosciuto';
        // A volte il paese è in event.country (codice ISO) o event.circuit.country (Nome esteso)
        const countryName = event.circuit?.country || event.country || 'N/A';
        
        // 3. Estrazione Layout Circuito (dal nuovo JSON path)
        let trackLayoutUrl: string | null = null;
        if (event.circuit?.track?.assets?.info?.path) {
            trackLayoutUrl = event.circuit.track.assets.info.path;
        }

        // 4. Estrazione Date Sessioni (Sprint e Gara) dai 'broadcasts' interni
        let raceDate: Date | null = null;
        let sprintDate: Date | null = null;
        const broadcasts = event.broadcasts || [];

        // Cerchiamo la Gara MotoGP. Anche la Sprint (SPR) ha kind RACE e viene prima della gara:
        // si cerca per shortname RAC e si ricade su kind RACE solo escludendo la Sprint
        const isMotoGpSession = (s: any) => s.category?.acronym === 'MGP' && s.type === 'SESSION';
        const raceSession =
            broadcasts.find((s: any) => isMotoGpSession(s) && s.shortname === 'RAC') ||
            broadcasts.find((s: any) => isMotoGpSession(s) && s.kind === 'RACE' && s.shortname !== 'SPR');
        
        if (raceSession && raceSession.date_start) {
            raceDate = new Date(raceSession.date_start);
        }

        // Cerchiamo la Sprint MotoGP
        const sprintSession = broadcasts.find((s: any) => 
            (s.shortname === 'SPR') && 
            s.category?.acronym === 'MGP'
        );

        if (sprintSession && sprintSession.date_start) {
            sprintDate = new Date(sprintSession.date_start);
        }

        // Se non troviamo la data specifica della gara, usiamo la fine dell'evento
        const finalRaceDate = raceDate || new Date(event.date_end);

        // 5. Determinazione Round (Sequence)
        // Cerchiamo la sequenza specifica per la MotoGP nel JSON
        const mgpCategory = event.event_categories?.find((c: any) => 
            c.category_id === '93888447-8746-4161-882c-e08a1d48447e' // UUID MotoGP 2026
        );
        const roundNumber = mgpCategory?.sequence || event.sequence || 0;

        // 6. Salvataggio nel DB
        await prisma.race.upsert({
          where: { apiEventId: event.id },
          update: {
            name: event.name || event.additional_name,
            circuit: circuitName,
            country: countryName,
            startDate: new Date(event.date_start),
            endDate: new Date(event.date_end),
            gpDate: finalRaceDate,
            sprintDate: sprintDate,
            round: roundNumber,
            season,
            trackLayoutUrl
          },
          create: {
            name: event.name || event.additional_name,
            circuit: circuitName,
            country: countryName,
            startDate: new Date(event.date_start),
            endDate: new Date(event.date_end),
            gpDate: finalRaceDate,
            sprintDate: sprintDate,
            round: roundNumber,
            season,
            apiEventId: event.id,
            trackLayoutUrl
          }
        });
        
        console.log(`✅ Sincronizzato GP: ${event.name} (Round ${roundNumber})`);
        processedCount++;
      }

      // Ricalcolo ordine cronologico di sicurezza (nel caso l'API abbia sequence null o errate)
      console.log('🔄 Verifica ordinamento round...');
      const races = await prisma.race.findMany({
        where: { season, name: { not: { contains: 'TEST' } } }, // Escludiamo test residui
        orderBy: { gpDate: 'asc' }
      });

      for (let i = 0; i < races.length; i++) {
        if (races[i].round !== i + 1) {
            await prisma.race.update({
            where: { id: races[i].id },
            data: { round: i + 1 }
            });
        }
      }
      
      console.log(`🎉 Calendario stagione ${season} completato! ${processedCount} GP importati.`);
      return processedCount;
    } catch (error) {
      console.error(`❌ Errore sincronizzazione calendario ${season}:`, error);
      throw error;
    }
  }
  
  async syncRaceResults(raceId: string) {
    try {
      const race = await prisma.race.findUnique({ where: { id: raceId } });
      if (!race || !race.apiEventId) throw new Error('Gara non trovata o mancano dati API');

      const resultsApiEventUuid = await this.getResultsApiEventUuid(race.apiEventId);

      let allCategoriesRaceFinished = true;

      for (const [categoryId, category] of Object.entries(CATEGORY_MAPPING)) {
        try {
          const sessionsResponse = await this.axiosInstance.get(`/results/sessions?eventUuid=${resultsApiEventUuid}&categoryUuid=${categoryId}`);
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
            await this.markSessionCancelled(raceId, category, SessionType.RACE);
          }
          if (sprintSession?.status === 'CANCELLED') {
            await this.markSessionCancelled(raceId, category, SessionType.SPRINT);
          }

          // Salva i risultati solo per le sessioni terminate
          if (raceSession && raceSession.status === 'FINISHED') {
            const resultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${raceSession.id}&test=false`);
            if (resultsResponse.data?.classification) {
              await this.saveRaceResults(raceId, category, resultsResponse.data.classification, SessionType.RACE);
              await this.saveSessionReport(raceId, category, SessionType.RACE, raceSession, resultsResponse.data.records);
            }
          }
          if (sprintSession && sprintSession.status === 'FINISHED') {
            const resultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${sprintSession.id}&test=false`);
            if (resultsResponse.data?.classification) {
              await this.saveRaceResults(raceId, category, resultsResponse.data.classification, SessionType.SPRINT);
              await this.saveSessionReport(raceId, category, SessionType.SPRINT, sprintSession, resultsResponse.data.records);
            }
          }
          if (fp1Session && fp1Session.status === 'FINISHED') {
            const resultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${fp1Session.id}&test=false`);
            if (resultsResponse.data?.classification) {
                await this.saveRaceResults(raceId, category, resultsResponse.data.classification, SessionType.FP1);
            }
          }
          if (fp2Session && fp2Session.status === 'FINISHED') {
            const resultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${fp2Session.id}&test=false`);
            if (resultsResponse.data?.classification) {
                await this.saveRaceResults(raceId, category, resultsResponse.data.classification, SessionType.FP2);
            }
          }
          // Sessioni del format 2027: solo informative, non entrano nel punteggio
          for (const [extraSession, sessionType] of [
            [fp3Session, SessionType.FP3],
            [sprintQualifyingSession, SessionType.SPRINT_QUALIFYING],
          ] as const) {
            if (extraSession?.status === 'FINISHED') {
              const extraResults = await this.fetchSessionResults(extraSession.id);
              if (extraResults) await this.saveRaceResults(raceId, category, extraResults, sessionType);
            }
          }
          if (prSession && prSession.status === 'FINISHED') {
            const resultsResponse = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${prSession.id}&test=false`);
            if (resultsResponse.data?.classification) {
                await this.saveRaceResults(raceId, category, resultsResponse.data.classification, SessionType.PR);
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
              await this.saveRaceResults(raceId, category, finalClassification, SessionType.QUALIFYING);
              await this.saveSessionReport(raceId, category, SessionType.QUALIFYING, q2Session, q2ResultsResponse.data.records);
            }
          }
        } catch (error) {
          console.error(`Errore sync risultati per ${category}:`, error);
        }
      }

      if (allCategoriesRaceFinished) {
        console.log(`🏁 Tutte le gare principali per ${race.name} sono terminate o annullate. Avvio calcolo punteggi...`);
        await this.calculateTeamScores(raceId, SessionType.RACE);
        if (race.sprintDate) {
          await this.calculateTeamScores(raceId, SessionType.SPRINT);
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

  private async sessionHasResults (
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

  async syncSession(raceId: string, category: Category, sessionType: SessionType): Promise<boolean> {
    const alreadyExists = await this.sessionHasResults(raceId, category, sessionType);
    
    if (alreadyExists) {
      console.log(`✅ [SKIP] ${category} - ${sessionType} già sincronizzata.`);
      return true; 
    }

    console.log(`🔄 [SYNC] Sincronizzazione ${category} - ${sessionType}...`);

    if (sessionType === SessionType.QUALIFYING) {
      return this.syncQualifyingResults(raceId, category);
    }
    if (sessionType === SessionType.RACE || sessionType === SessionType.SPRINT) {
      return this.syncRaceOrSprint(raceId, category, sessionType);
    }
    if (sessionType === SessionType.SPRINT_QUALIFYING) {
      return this.syncSprintQualifying(raceId, category);
    }
    if (sessionType.startsWith('FP') || sessionType === 'PR') {
      return this.syncPractice(raceId, category, sessionType as 'FP1' | 'FP2' | 'FP3' | 'PR');
    }
    
    console.warn(`[SKIP] Tipo di sessione non gestito: ${sessionType}`);
    return false;
  }

  private async syncRaceOrSprint(raceId: string, category: Category, sessionType: 'RACE' | 'SPRINT'): Promise<boolean> {
    const race = await this.findRace(raceId);
    if (!race) return false;

    const categoryId = this.getApiCategoryId(category);
    if (!categoryId) return false;

    try {
        const apiSessionType = sessionType.slice(0, 3); // "RAC" o "SPR"

        // Recuperiamo tutte le sessioni
        const allSessions = await this.getAllApiSessions(race.apiEventId!, categoryId);
        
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

        return await this.processAndSaveSessionResults(race, category, sessionType, session);
    } catch (error) {
        console.error(`[FAIL] Errore sync di ${race.name} - ${category} - ${sessionType}:`, error);
        return false;
    }
  }

  private async syncSprintQualifying(raceId: string, category: Category): Promise<boolean> {
    const race = await this.findRace(raceId);
    const categoryId = this.getApiCategoryId(category);
    if (!race || !categoryId) return false;

    try {
      const allSessions = await this.getAllApiSessions(race.apiEventId!, categoryId);
      const session = pickSprintQualifyingSession<any>(allSessions);
      return await this.processAndSaveSessionResults(race, category, SessionType.SPRINT_QUALIFYING, session);
    } catch (error) {
      console.error(`[FAIL] Errore sync Sprint Qualifying di ${race.name} - ${category}:`, error);
      return false;
    }
  }

  private async syncPractice(raceId: string, category: Category, sessionType: 'FP1' | 'FP2' | 'FP3' | 'PR'): Promise<boolean> {
    const race = await this.findRace(raceId);
    if (!race) return false;

    const categoryId = this.getApiCategoryId(category);
    if (!categoryId) return false;

    try {
        const sessionNumber = parseInt(sessionType.replace(/[^0-9]/g, ''), 10) || null;
        const type = sessionType.replace(/[0-9]/g, '');
        
        const session = await this.findApiSession (
            race.apiEventId!, 
            categoryId, 
            s => s.type === sessionType || (s.type === type && s.number === sessionNumber)
        );

        return await this.processAndSaveSessionResults(race, category, sessionType, session);
    } catch (error) {
        console.error(`[FAIL] Errore sync di ${race.name} - ${category} - ${sessionType}:`, error);
        return false;
    }
  }
  
  private async syncQualifyingResults(raceId: string, category: Category): Promise<boolean> {
    const race = await this.findRace(raceId);
    const categoryId = this.getApiCategoryId(category);
    if (!race || !categoryId) return false;
    
    try {
        const allSessions = await this.getAllApiSessions(race.apiEventId!, categoryId);
        const { q1: q1Session, q2: q2Session } = pickQualifyingSessions<any>(allSessions);

        if (q2Session?.status === 'CANCELLED') {
            await this.markSessionCancelled(raceId, category, SessionType.QUALIFYING);
            return true;
        }

        if (q1Session?.status !== 'FINISHED' || q2Session?.status !== 'FINISHED') {
            console.log(`[WAIT] Qualifiche per ${race.name} - ${category} non ancora concluse.`);
            return false;
        }
        
        const q2Data = await this.fetchClassification(q2Session.id);
        const q2Results = q2Data?.classification ?? null;
        const q1Results = await this.fetchSessionResults(q1Session.id);
        
        if (!q2Results || !q1Results) {
            console.log(`[FAIL] Dati di qualifica mancanti per ${race.name} - ${category}.`);
            return false;
        }

        const finalClassification = this.mergeQualifyingResults(q2Results, q1Results);
        
        await this.saveRaceResults(raceId, category, finalClassification, SessionType.QUALIFYING);
        await this.saveSessionReport(raceId, category, SessionType.QUALIFYING, q2Session, q2Data?.records);
        console.log(`[OK] Risultati qualifiche (Q1+Q2) salvati per ${race.name} - ${category}`);
        return true;
    } catch (error) {
        console.error(`[FAIL] Errore sync qualifiche per ${race.name} - ${category}:`, error);
        return false;
    }
  }

  private async fetchSessionResults(sessionId: string): Promise<any[] | null> {
      return (await this.fetchClassification(sessionId))?.classification ?? null;
  }

  // Classifica ufficiale con i record della sessione (giro più veloce, record della pista)
  private async fetchClassification(sessionId: string): Promise<{ classification: any[]; records: any[] } | null> {
      try {
        const response = await axios.get(`https://api.pulselive.motogp.com/motogp/v2/results/classifications?session=${sessionId}&test=false`);
        const classification = response.data?.classification;
        return classification ? { classification, records: response.data?.records ?? [] } : null;
      } catch (error) {
        console.error(`Errore nel fetch dei risultati per la sessione ${sessionId}`, error);
        return null;
      }
  }

  // Condizioni, giro più veloce e record della pista di una sessione; il giro più veloce di gara
  // e Sprint si segna anche sul risultato del pilota. Non blocca mai il salvataggio dei risultati.
  private async saveSessionReport(raceId: string, category: Category, sessionType: SessionType, apiSession: any, records: unknown) {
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

  private async processAndSaveSessionResults(race: Race, category: Category, sessionType: SessionType, session: any): Promise<boolean> {
    if (!session) {
      console.log(`[INFO] Sessione ${sessionType} per ${race.name} - ${category} non trovata.`);
      return false;
    }

    if (session.status === 'FINISHED') {
      const data = await this.fetchClassification(session.id);
      
      if (data) {
        await this.saveRaceResults(race.id, category, data.classification, sessionType);
        if (sessionType === SessionType.RACE || sessionType === SessionType.SPRINT) {
          await this.saveSessionReport(race.id, category, sessionType, session, data.records);
        }
        console.log(`[OK] Risultati salvati per ${race.name} - ${category} - ${sessionType}`);
        return true;
      }
    } 
    // Caso 2: Sessione è una ripartenza (Gara 2, 3, ecc.) e si trova in stato NOT-STARTED
    else if (session.status === 'NOT-STARTED' && session.number > 1) {
      console.log(`[INFO] Trovata ripartenza (Gara ${session.number}) per ${race.name} in stato NOT-STARTED. Tento il fetch dei risultati...`);
      const data = await this.fetchClassification(session.id);
      
      if (data) {
        await this.saveRaceResults(race.id, category, data.classification, sessionType);
        if (sessionType === SessionType.RACE || sessionType === SessionType.SPRINT) {
          await this.saveSessionReport(race.id, category, sessionType, session, data.records);
        }
        console.log(`[OK] Risultati salvati per Gara ${session.number} di ${race.name} - ${category} - ${sessionType}`);
        return true;
      } else {
         console.log(`[INFO] Gara ${session.number} non ha ancora risultati disponibili nel sistema (Stato: ${session.status}).`);
      }
    } 
    // Caso 3: Sessione annullata dall'organizzazione (es. maltempo)
    else if (session.status === 'CANCELLED') {
      await this.markSessionCancelled(race.id, category, sessionType);
      return true;
    }
    // Nessun caso soddisfatto (es. LIVE o NOT-STARTED ma è la Gara 1)
    else {
      console.log(`[INFO] Sessione ${sessionType} per ${race.name} - ${category} non elaborabile (Stato: ${session.status}, Numero: ${session.number || 'N/A'}).`);
    }
    return false;
  }

  private async markSessionCancelled(raceId: string, category: Category, session: SessionType) {
    await prisma.raceCancellation.upsert({
      where: { raceId_category_session: { raceId, category, session } },
      update: {},
      create: { raceId, category, session },
    });
    console.log(`[CANCELLED] Sessione ${session} - ${category} annullata per la gara ${raceId}.`);
  }

  private mergeQualifyingResults(q2Results: any[], q1Results: any[]): any[] {
    const q2RiderIds = new Set(q2Results.map((r: any) => r.rider.riders_api_uuid));
    const q1RidersToAppend = q1Results.filter((r: any) => !q2RiderIds.has(r.rider.riders_api_uuid));
    const lastQ2Position = q2Results.length;
    
    const finalQ1Riders = q1RidersToAppend.map((rider: any, index: number) => ({
        ...rider,
        position: lastQ2Position + index + 1,
    }));

    return [...q2Results, ...finalQ1Riders];
  }

  private async findRace(raceId: string): Promise<Race | null> {
    const race = await prisma.race.findUnique({ where: { id: raceId } });
    if (!race || !race.apiEventId) {
        console.error(`[HELPER] Gara non trovata o senza apiEventId: ${raceId}`);
        return null;
    }
    return race;
  }

  private getApiCategoryId(category: Category): string | undefined {
    return Object.keys(CATEGORY_MAPPING).find(key => CATEGORY_MAPPING[key] === category);
  }
  
  private async getAllApiSessions(eventUuid: string, categoryUuid: string): Promise<any[]> {
    const resultsApiEventUuid = await this.getResultsApiEventUuid(eventUuid);
    const response = await this.axiosInstance.get(`/results/sessions?eventUuid=${resultsApiEventUuid}&categoryUuid=${categoryUuid}`);
    return response.data;
  }
  
  private async findApiSession(eventUuid: string, categoryUuid: string, filter: (s: any) => boolean): Promise<any | null> {
    const sessions = await this.getAllApiSessions(eventUuid, categoryUuid);
    return sessions.find(filter) || null;
  }

  private async getResultsApiEventUuid(apiEventId: string): Promise<string> {
    try {
      const response = await this.axiosInstance.get(`/events/${apiEventId}`);
      
      if (response.data && response.data['results-api-event-uuid']) {
        return response.data['results-api-event-uuid'];
      }
      
      return apiEventId; 
    } catch (error) {
      console.warn(`[API] Impossibile recuperare i dettagli dell'evento (ID: ${apiEventId}). Uso l'ID base.`, error);
      return apiEventId;
    }
  }

  // --- 🔴 METODO AGGIORNATO CON L'ALGORITMO E IL FIX DELLE POSIZIONI ---
  private async saveRaceResults(raceId: string, category: Category, classification: any[], session: SessionType) {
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
        rider = await this.fetchAndCreateRider(result.rider.riders_api_uuid, category);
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

  private async fetchAndCreateRider(apiRiderId: string, category: Category): Promise<Rider | null> {
    try {
        console.log(`[RIDER FETCH] Pilota con ID API ${apiRiderId} non trovato nel DB. Tentativo di recupero dall'API MotoGP...`);
        const response = await this.axiosInstance.get(`/riders/${apiRiderId}`);
        const apiRider = response.data;

        if (!apiRider) {
            console.log(`[RIDER FETCH] Nessun dato trovato dall'API per l'ID ${apiRiderId}.`);
            return null;
        }

        const riderFullName = `${apiRider.name} ${apiRider.surname}`;
        const careerStep = apiRider.current_career_step;

        const riderData = {
            name: riderFullName,
            apiRiderId: apiRider.id,
            category,
            number: careerStep?.number || 999, 
            team: careerStep?.sponsored_team || 'Team Sconosciuto',
            nationality: apiRider.country?.iso || 'N/A',
            value: 0,
            isActive: true,
            photoUrl: careerStep?.pictures?.profile?.main ?? careerStep?.pictures?.portrait,
            riderType: getRiderType(apiRider) || RiderType.WILDCARD,
        };

        const newRider = await prisma.rider.create({
            data: riderData
        });
        console.log(`[RIDER FETCH] Pilota "${newRider.name}" creato con successo nel DB.`);
        return newRider;
    } catch (error) {
        console.error(`[RIDER FETCH] ❌ Errore durante il recupero e la creazione del pilota con ID API ${apiRiderId}:`, error);
        return null;
    }
  }

  async calculateTeamScores(raceId: string, session: SessionType): Promise<RaceScoringPlan | null> {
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
  
  private mapLegacyCategory(legacyId: number): Category | null {
    switch (legacyId) {
      case 3: return Category.MOTOGP;
      case 2: return Category.MOTO2;
      case 1: return Category.MOTO3;
      default: return null;
    }
  }

  private calculateRiderValue(apiRider: any): number {
    const baseValue = 50;
    const championships = apiRider.championships?.length || 0;
    const wins = apiRider.victories || 0;
    
    return Math.min(200, baseValue + (championships * 30) + (wins * 2));
  }
}

export const motogpApi = new MotoGPApiService();