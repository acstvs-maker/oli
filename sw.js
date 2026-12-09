// Service worker do Oli: guarda os arquivos do app para funcionar sem internet.
// Estratégia: tenta a rede primeiro (para pegar atualizações) e usa o cache
// se estiver sem internet ou se a rede demorar.
const CACHE = 'oli-v2';

const ARQUIVOS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './js/app.js',
  './js/logic.js',
  './js/util.js',
  './js/storage.js',
  './js/icons.js',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Apaga só caches antigos do próprio Oli; nunca os de outros apps do mesmo domínio (ex.: Nana).
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('oli-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.url.includes('dados-iniciais')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await Promise.race([fetch(req, { cache: 'no-cache' }), timeout(4000)]);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return cache.match('./index.html');
      return new Response('Sem conexão', { status: 503 });
    }
  })());
});
