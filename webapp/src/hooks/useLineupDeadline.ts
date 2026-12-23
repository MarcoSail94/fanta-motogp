import { useEffect, useState } from 'react';
import { differenceInDays, differenceInHours } from 'date-fns';
import { getLineupDeadlineDate } from '../utils/raceDates';

// Quanto manca per schierare la formazione della gara, aggiornato mentre la pagina è aperta
export function useLineupDeadline(race: any) {
  const [isLocked, setIsLocked] = useState(false);
  const deadline = race ? getLineupDeadlineDate(race) : null;

  // Controllo in tempo reale per lo stato di blocco (gara in corso)
  useEffect(() => {
    if (!deadline) return;
    const checkLocked = () => setIsLocked(new Date() >= deadline);
    checkLocked(); // Controllo iniziale
    const interval = setInterval(checkLocked, 60000); // Check ogni minuto
    return () => clearInterval(interval);
  }, [deadline]);

  const days = deadline ? differenceInDays(deadline, new Date()) : 0;
  const hours = deadline ? differenceInHours(deadline, new Date()) : 0;

  return {
    deadline,
    isLocked,
    shortLabel: !deadline ? '-' : isLocked ? 'Chiusa' : days > 0 ? `${days}g` : `${Math.max(0, hours)}h`,
    countdownLabel: days > 0 ? `${days} giorni` : hours > 0 ? `${hours} ore` : 'In scadenza',
  };
}
