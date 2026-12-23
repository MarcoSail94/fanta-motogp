import { lazy, type ComponentType } from 'react';

const RELOAD_KEY = 'pageReloaded';

// Carica una pagina solo quando si apre. A ogni rilascio i file cambiano nome: chi ha ancora aperta
// la versione vecchia non li trova più, quindi l'app si ricarica una volta sola e riparte aggiornata.
export function lazyPage(load: () => Promise<{ default: ComponentType }>) {
  return lazy(async () => {
    let leaving = false;
    const onLeave = () => { leaving = true; };
    window.addEventListener('beforeunload', onLeave);

    try {
      const page = await load();
      sessionStorage.removeItem(RELOAD_KEY);
      return page;
    } catch (error) {
      // Chi va altrove mentre il file sta arrivando lo interrompe: ricaricare annullerebbe la sua navigazione.
      // Se dopo qualche secondo è ancora qui, vede l'errore come negli altri casi
      if (leaving) await new Promise((resolve) => setTimeout(resolve, 5000));
      // Senza rete, o se ricaricare non è bastato, decide la persona (vedi PageErrorBoundary)
      if (leaving || !navigator.onLine || sessionStorage.getItem(RELOAD_KEY)) throw error;
      sessionStorage.setItem(RELOAD_KEY, '1');
      window.location.reload();
      return new Promise<never>(() => {});
    } finally {
      window.removeEventListener('beforeunload', onLeave);
    }
  });
}
