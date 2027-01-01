/* NR Space — network-first shell, offline fallback for navigations only. */
const CACHE = 'nr-space-pwa-v5';
// Фото карточек с WB: WB отдаёт их с кэшем всего на сутки. Храним у себя и показываем сразу, свежую копию подтягиваем в фоне.
const PHOTOS = 'nr-photos-v1';
const PHOTO_MAX = 900;
// Файлы сайта, которые под этим именем никогда не меняются (сборка ставит в имя отпечаток содержимого), и шрифты:
// второй раз не качаем, даже если сервер не разрешил браузеру их хранить.
const ASSETS = 'nr-assets-v1';
const ASSET_MAX = 260;
const isAsset = (p) => /^\/dist\/[^/]+\.[0-9a-f]{10}\.(min\.)?(js|css)$/.test(p) || /^\/fonts\/.+\.woff2$/.test(p);
const isWbPhoto = (u) => /(^|\.)wbbasket\.ru$/.test(u.hostname) && u.pathname.indexOf('/images/') >= 0;
const PRECACHE = [
    '/offline.html',
    '/nr-fox.js',
    '/manifest.json',
    '/favicon.ico',
    '/icons/logo-nr.svg',
    '/icons/favicon.png',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/icons/icon-512-maskable.png',
    '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE)
            .then((cache) => cache.addAll(PRECACHE))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== PHOTOS && k !== ASSETS).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (isWbPhoto(url)) {
        event.respondWith(photoSwr(event, req));
        return;
    }
    if (url.origin !== self.location.origin) return;

    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req).catch(() => caches.match('/offline.html'))
        );
        return;
    }

    if (isAsset(url.pathname)) {
        event.respondWith(assetFirst(event, req));
        return;
    }

    if (
        url.pathname === '/offline.html' ||
        url.pathname === '/manifest.json' ||
        url.pathname.startsWith('/icons/') ||
        url.pathname.startsWith('/splash/')
    ) {
        event.respondWith(
            caches.match(req).then((hit) => hit || fetch(req).then((res) => {
                const copy = res.clone();
                caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
                return res;
            }))
        );
    }
});

let assetTrimAt = 0;
async function assetKeep(url, res) {
    const cache = await caches.open(ASSETS);
    await cache.put(url, res);
    if (Date.now() - assetTrimAt < 60000) return;
    assetTrimAt = Date.now();
    const keys = await cache.keys();   // старые версии уходят первыми
    if (keys.length > ASSET_MAX) await Promise.all(keys.slice(0, keys.length - ASSET_MAX).map((k) => cache.delete(k)));
}
async function assetFirst(event, req) {
    const hit = await caches.open(ASSETS).then((c) => c.match(req.url)).catch(() => null);
    if (hit) return hit;
    const res = await fetch(req);
    // храним только настоящий файл: страницу «не найдено» вместо скрипта не запоминаем
    if (res.status === 200 && /javascript|css|font|octet-stream/.test(res.headers.get('content-type') || '')) event.waitUntil(assetKeep(req.url, res.clone()).catch(() => {}));
    return res;
}

// Фото показываем, как только WB ответил; запись в кэш идёт потом. Сохранённую копию обновляем не чаще раза в сутки:
// раньше каждое показанное фото качалось заново и занимало очередь у новых, и плитки по нескольку секунд стояли пустыми (28 декабря 2026).
const PHOTO_FRESH = 86400000, PHOTO_WAIT = 9000;
let trimAt = 0;
async function photoKeep(url, res) {
    const cache = await caches.open(PHOTOS);
    await cache.put(url, new Response(await res.blob(), { headers: { 'content-type': res.headers.get('content-type') || 'image/webp', 'x-at': String(Date.now()) } }));
    if (Date.now() - trimAt < 60000) return;
    trimAt = Date.now();
    const keys = await cache.keys();
    if (keys.length > PHOTO_MAX) await Promise.all(keys.slice(0, keys.length - PHOTO_MAX).map((k) => cache.delete(k)));
}
function photoNet(event, url) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), PHOTO_WAIT);
    return fetch(url, { mode: 'cors', referrerPolicy: 'no-referrer', signal: stop.signal }).then((res) => {
        const keep = res.ok ? photoKeep(url, res.clone()).catch(() => {}) : Promise.resolve();
        event.waitUntil(keep.then(() => clearTimeout(t)));
        return res;
    }, (e) => { clearTimeout(t); throw e; });
}
async function photoSwr(event, req) {
    const hit = await caches.open(PHOTOS).then((c) => c.match(req.url)).catch(() => null);
    if (!hit) return photoNet(event, req.url);   // не ответил вовремя: страница сама попробует ещё раз (nr-ui.js)
    if (Date.now() - Number(hit.headers.get('x-at') || 0) > PHOTO_FRESH) event.waitUntil(photoNet(event, req.url).catch(() => {}));
    return hit;
}
