// Quindici service worker: makes the site installable and playable offline.
//
// Same-origin requests go to the network first, so a deploy shows up on the next visit, and fall back
// to the copy cached on the last visit when there's no connection. Google Fonts are served from cache
// and refreshed in the background. Everything else (analytics, the leaderboard API) is left alone.
//
// Bump VERSION when the precache list changes; old caches are removed on activate.
const VERSION = 'v1';
const CACHE = 'quindici-' + VERSION;
const FONTS = 'quindici-fonts';

const SHELL = [
    '/',
    '/solver/',
    '/leaderboard/',
    '/manifest.webmanifest',
    '/tokens.css',
    '/style.css',
    '/js/puzzle.js',
    '/js/scoring.js',
    '/js/storage.js',
    '/js/share.js',
    '/js/api.js',
    '/js/game.js',
    '/js/pwa.js',
    '/daily/boards.json',
    '/solver/style.css',
    '/solver/entry.js',
    '/solver/solver.js',
    '/solver/solverWorker.js',
    '/solver/gif.js',
    '/solver/gif.worker.js',
    '/leaderboard/style.css',
    '/leaderboard/leaderboard.js',
    '/assets/favicon-16x16.png',
    '/assets/favicon-32x32.png',
    '/assets/favicon-48x48.png',
    '/assets/icons/icon-192.png',
    '/assets/icons/apple-touch-icon.png',
];

// How long a page load waits for the network before showing the cached copy.
const NAV_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
    // One missing file shouldn't stop the rest from being cached.
    event.waitUntil(caches.open(CACHE).then(cache =>
        Promise.allSettled(SHELL.map(url => cache.add(new Request(url, { cache: 'reload' }))))));
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(caches.keys()
        .then(keys => Promise.all(keys.filter(k => k.startsWith('quindici-') && k !== CACHE && k !== FONTS).map(k => caches.delete(k))))
        .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);

    if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
        event.respondWith(staleWhileRevalidate(req));
        return;
    }
    if (url.origin !== self.location.origin) return;

    event.respondWith(networkFirst(req, url));
});

async function networkFirst(req, url) {
    const cache = await caches.open(CACHE);
    const navigate = req.mode === 'navigate';
    const key = navigate ? pageKey(url) : req;
    const network = fetch(req).then((res) => {
        // Keep a copy of good responses. Pages are stored without their query string, so
        // /solver/?board=… and /daily/31 still have something to fall back to offline.
        if (res.ok && res.type === 'basic') cache.put(key, res.clone());
        return res;
    });
    const cached = () => cache.match(key).then(hit => hit || (navigate ? cache.match('/') : undefined));

    if (!navigate) return network.catch(() => cached().then(hit => hit || Promise.reject(new Error('offline'))));

    // A page waits a few seconds for the network, then shows the cached copy if there is one
    // (on a weak connection). With nothing cached it keeps waiting. Offline, any page that was
    // never cached falls back to the game.
    network.catch(() => {});
    const slow = new Promise(resolve => setTimeout(resolve, NAV_TIMEOUT_MS)).then(() => cache.match(key));
    return Promise.race([network, slow.then(hit => hit || network)])
        .catch(() => cached().then(hit => hit || Promise.reject(new Error('offline'))));
}

// /daily/31 is served the game page, so it shares the game's cache entry.
function pageKey(url) {
    if (/^\/daily\//.test(url.pathname)) return '/';
    return url.pathname;
}

async function staleWhileRevalidate(req) {
    const cache = await caches.open(FONTS);
    const hit = await cache.match(req);
    const fresh = fetch(req).then((res) => {
        if (res.ok || res.type === 'opaque') cache.put(req, res.clone());
        return res;
    }).catch(() => hit);
    return hit || fresh;
}
