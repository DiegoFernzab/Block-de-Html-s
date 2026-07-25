// Service worker mínimo: solo habilita la instalación como PWA.
// ponytail: sin estrategia de cache; todo pasa directo a la red. Si el día
// de mañana se quiere trabajar offline, acá es donde agregar cache.match/put.
self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', () => {})
