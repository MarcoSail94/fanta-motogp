// Service worker delle notifiche push. Non salva pagine in cache: l'app si aggiorna come sempre.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // Contenuto non leggibile: si mostra comunque un avviso generico
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Fanta MotoGP', {
      body: data.body || 'Apri l\'app per i dettagli.',
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      // L'ultimo avviso sostituisce quello del giorno prima
      tag: 'lineup-reminder',
      renotify: true,
      data: { url: data.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;

  event.waitUntil((async () => {
    const [client] = await self.clients.matchAll({ type: 'window' });
    if (!client) return self.clients.openWindow(url);
    await client.focus();
    // Se la pagina è già quella giusta non si ricarica: potrebbe esserci una formazione non salvata
    return client.url === url ? undefined : client.navigate(url);
  })());
});
