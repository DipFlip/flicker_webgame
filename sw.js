// Lets the installed game open without a connection. Online it always fetches the newest files.

const CACHE = 'flicker';
const FILES = [
  './', 'style.css', 'manifest.webmanifest', 'icon-192.png',
  'fonts/shrikhand.woff2', 'fonts/barlow-condensed-600.woff2',
  'js/art.js', 'js/audio.js', 'js/bot.js', 'js/levels.js',
  'js/main.js', 'js/match.js', 'js/physics.js', 'js/purse.js',
  'js/room.js', 'js/skins.js', 'js/swipe.js',
  'img/play-things.webp', 'img/play-bars.webp', 'img/play-rail.webp', 'img/play-napkin.webp',
  'img/play-card.webp', 'img/play-card-shadow.webp', 'img/play-floor.webp', 'img/play-table.webp',
  'img/play-coin-gold.webp', 'img/play-coin-copper.webp', 'img/play-coin-silver.webp',
  'img/play-coin-cap.webp', 'img/play-coin-chip.webp', 'img/play-coin-cookie.webp',
  'img/play-wear-grit.webp', 'img/play-wear-scuffs.webp', 'img/play-wear-wood.webp', 'img/play-wear-cloth.webp',
  'img/play-wear-folds.webp', 'img/play-wear-paper.webp', 'img/play-wear-card.webp',
  'img/reward-coin-gold.webp', 'img/reward-coin-copper.webp', 'img/reward-coin-silver.webp', 'img/reward-coin-cap.webp',
  'img/reward-coin-chip.webp', 'img/reward-coin-cookie.webp', 'img/reward-table-mint.webp', 'img/reward-table-gingham.webp',
  'img/reward-table-walnut.webp', 'img/reward-table-terrazzo.webp', 'img/reward-table-night.webp', 'img/reward-board-paper.webp',
  'img/reward-board-ticking.webp', 'img/reward-board-kraft.webp', 'img/reward-board-card.webp', 'img/reward-board-slate.webp',
  'img/purse-stage.webp', 'img/purse-shadow.webp', 'img/purse-0.webp', 'img/purse-1.webp', 'img/purse-2.webp',
  'img/room.webp', 'img/things.webp', 'img/hand-L-press.webp', 'img/hand-L-hover.webp',
  'img/hand-R-press.webp', 'img/hand-R-hover.webp', 'img/shadow-L-press.webp', 'img/shadow-L-hover.webp',
  'img/shadow-R-press.webp', 'img/shadow-R-hover.webp', 'img/coin-gold.webp', 'img/coin-copper.webp',
  'img/coin-silver.webp', 'img/coin-cap.webp', 'img/coin-chip.webp', 'img/coin-cookie.webp',
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(request);
      if (fresh.ok) cache.put(request, fresh.clone());
      return fresh;
    } catch (err) {
      const saved = await cache.match(request, { ignoreSearch: true }) ?? (request.mode === 'navigate' ? await cache.match('./') : null);
      if (saved) return saved;
      throw err;
    }
  })());
});
