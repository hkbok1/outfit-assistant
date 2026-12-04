/* 穿搭助手 MVP Service Worker：静态资源缓存优先，页面网络优先并回退缓存 */
const CACHE_NAME = 'outfit-assistant-mvp-v3'
const PRECACHE = [
  '/',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/illustrations/outfits/HOT.png',
  '/illustrations/outfits/WARM.png',
  '/illustrations/outfits/MILD.png',
  '/illustrations/outfits/COOL.png',
  '/illustrations/outfits/CHILLY.png',
  '/illustrations/outfits/FREEZING.png',
  '/illustrations/outfits/COMMUTE-HOT.png',
  '/illustrations/outfits/COMMUTE-WARM.png',
  '/illustrations/outfits/COMMUTE-MILD.png',
  '/illustrations/outfits/COMMUTE-COOL.png',
  '/illustrations/outfits/COMMUTE-CHILLY.png',
  '/illustrations/outfits/COMMUTE-FREEZING.png',
  '/illustrations/outfits/DATE-HOT.png',
  '/illustrations/outfits/DATE-WARM.png',
  '/illustrations/outfits/DATE-MILD.png',
  '/illustrations/outfits/DATE-COOL.png',
  '/illustrations/outfits/DATE-CHILLY.png',
  '/illustrations/outfits/DATE-FREEZING.png',
  '/illustrations/outfits/INTERVIEW-HOT.png',
  '/illustrations/outfits/INTERVIEW-WARM.png',
  '/illustrations/outfits/INTERVIEW-MILD.png',
  '/illustrations/outfits/INTERVIEW-COOL.png',
  '/illustrations/outfits/INTERVIEW-CHILLY.png',
  '/illustrations/outfits/INTERVIEW-FREEZING.png',
  '/illustrations/outfits/SPORT-HOT.png',
  '/illustrations/outfits/SPORT-WARM.png',
  '/illustrations/outfits/SPORT-MILD.png',
  '/illustrations/outfits/SPORT-COOL.png',
  '/illustrations/outfits/SPORT-CHILLY.png',
  '/illustrations/outfits/SPORT-FREEZING.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // 页面导航：网络优先，失败回退缓存（离线可打开外壳）
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE_NAME).then((cache) => cache.put('/', copy))
          return response
        })
        .catch(() => caches.match('/')),
    )
    return
  }

  // 同源静态资源：缓存优先，后台更新
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
          }
          return response
        })
        .catch(() => cached)
      return cached || network
    }),
  )
})
