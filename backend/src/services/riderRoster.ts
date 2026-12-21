import type { Category } from '@prisma/client';

// Sotto questa soglia l'elenco di una categoria è considerato incompleto (risposta API parziale)
export const MIN_PUBLISHED_RIDERS = 15;

// Categorie con un elenco piloti completo nella risposta dell'API
export const publishedCategoriesOf = (apiCategories: readonly Category[]) => {
  const counts = new Map<Category, number>();
  apiCategories.forEach(category => counts.set(category, (counts.get(category) ?? 0) + 1));
  return new Set([...counts].filter(([, count]) => count >= MIN_PUBLISHED_RIDERS).map(([category]) => category));
};

export interface StoredRider {
  id: string;
  apiRiderId: string | null;
  category: Category;
  isActive: boolean;
}

// Piloti da disattivare dopo la sincronizzazione: quelli che l'API non elenca più, ma solo
// nelle categorie di cui l'API ha già pubblicato l'elenco della stagione. Una categoria
// ancora assente (es. la Moto3 a dicembre) resta com'è finché non escono i suoi piloti.
export const ridersToDeactivate = (
  storedRiders: readonly StoredRider[],
  apiRiderIds: ReadonlySet<string>,
  publishedCategories: ReadonlySet<Category>
) => storedRiders.filter(rider =>
  rider.isActive &&
  publishedCategories.has(rider.category) &&
  !(rider.apiRiderId && apiRiderIds.has(rider.apiRiderId))
);
