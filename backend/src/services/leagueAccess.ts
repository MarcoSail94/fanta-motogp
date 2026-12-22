import type { PrismaClient } from '@prisma/client';

export interface AccessDenied {
  status: 401 | 403 | 404;
  error: string;
}

// Chi può leggere una lega: le pubbliche tutti, le private solo i membri.
// Restituisce null se l'accesso è consentito, altrimenti la risposta da dare.
export const checkLeagueReadAccess = async (
  prisma: PrismaClient,
  leagueId: string,
  userId: string | undefined
): Promise<AccessDenied | null> => {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    select: { isPrivate: true }
  });
  if (!league) return { status: 404, error: 'Lega non trovata' };
  if (!league.isPrivate) return null;
  if (!userId) return { status: 401, error: 'Autenticazione richiesta per accedere a questa lega' };

  const membership = await prisma.leagueMember.findUnique({
    where: { userId_leagueId: { userId, leagueId } },
    select: { userId: true }
  });
  return membership ? null : { status: 403, error: 'Non sei membro di questa lega' };
};
