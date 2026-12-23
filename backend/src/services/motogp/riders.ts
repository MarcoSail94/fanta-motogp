// backend/src/services/motogp/riders.ts
import { Category, Rider, RiderType } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { publishedCategoriesOf, ridersToDeactivate } from '../riderRoster';
import { motogpHttp } from './api';

const SCORING_CATEGORY_ORDER: Category[] = [Category.MOTOGP, Category.MOTO2, Category.MOTO3];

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

function mapLegacyCategory(legacyId: number): Category | null {
  switch (legacyId) {
    case 3: return Category.MOTOGP;
    case 2: return Category.MOTO2;
    case 1: return Category.MOTO3;
    default: return null;
  }
}

function calculateRiderValue(apiRider: any): number {
  const baseValue = 50;
  const championships = apiRider.championships?.length || 0;
  const wins = apiRider.victories || 0;

  return Math.min(200, baseValue + (championships * 30) + (wins * 2));
}

// Elenco piloti della stagione in corso
export async function syncRiders() {
  try {
    console.log('🏍️ Sincronizzazione piloti in corso...');
    const response = await motogpHttp.get('/riders');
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

      const category = mapLegacyCategory(careerStep.category.legacy_id);

      if (!category) {
        console.log(`🟡 SKIPPATO: ${riderFullName} - Categoria non gestita (${careerStep.category.name}).`);
        skippedCount++;
        continue;
      }

      apiRiderIds.add(apiRider.id);
      apiCategories.push(category);

      const value = calculateRiderValue(apiRider);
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

// Chi compare nei risultati ma non nell'elenco (es. wild card) viene recuperato e creato
export async function fetchAndCreateRider(apiRiderId: string, category: Category): Promise<Rider | null> {
  try {
      console.log(`[RIDER FETCH] Pilota con ID API ${apiRiderId} non trovato nel DB. Tentativo di recupero dall'API MotoGP...`);
      const response = await motogpHttp.get(`/riders/${apiRiderId}`);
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
