// DS3D Gestão - service worker: recebe as notificações push e abre a app no sítio certo.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
    let aviso = {};
    try { aviso = event.data ? event.data.json() : {}; } catch (e) { aviso = { corpo: event.data && event.data.text() }; }
    const titulo = aviso.titulo || 'DS 3D PRINT';
    const opcoes = {
        body: aviso.corpo || '',
        icon: '/app/icon-192.png',
        badge: '/app/icon-192.png',
        tag: aviso.etiqueta || undefined,
        data: { url: aviso.url || '/app/' },
    };
    event.waitUntil(Promise.all([
        self.registration.showNotification(titulo, opcoes),
        self.navigator && self.navigator.setAppBadge ? self.navigator.setAppBadge().catch(() => {}) : Promise.resolve(),
    ]));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    const destino = new URL((event.notification.data && event.notification.data.url) || '/app/', self.location.origin).href;
    event.waitUntil((async () => {
        const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const j of janelas) {
            if (j.url.includes('/app/')) {
                j.postMessage({ tipo: 'abrir', url: destino });
                return j.focus();
            }
        }
        return self.clients.openWindow(destino);
    })());
});
