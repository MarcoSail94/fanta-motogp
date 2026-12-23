// backend/src/services/motogp/calendar.ts
import { prisma } from '../../lib/prisma';
import { isSeasonNotFoundError } from '../calendarSeasons';
import { motogpHttp } from './api';

// Con allowMissing una stagione non ancora pubblicata non è un errore: restituisce null
export async function syncRaceCalendar(season: number = new Date().getFullYear(), { allowMissing = false } = {}): Promise<number | null> {
  try {
    console.log(`📅 Sincronizzazione calendario ${season} tramite nuova API...`);

    // Chiamata unica che recupera tutto il calendario con dettagli
    let response;
    try {
      response = await motogpHttp.get(`/events?seasonYear=${season}`);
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
