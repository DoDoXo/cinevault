/* 幕境 LUMIÈRE PWA Service Worker：版本化静态外壳秒开 + 离线兜底 + 配额安全图片缓存 */
const CACHE = 'lumiere-shell-v65'
const SHELL = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  './assets/index-LbQbQm_Y.js?v=270',
  './assets/index-qD7tQxXX.css?v=270',
  './assets/watchparty.js?v=270',
  './assets/adfilter.js?v=270',
  './assets/resilience.js?v=270',
  './assets/prewarm.js?v=270',
  './assets/imgopt.js?v=270',
  './assets/enhance.js?v=270',
  './assets/t4bridge.js?v=270',
  './assets/subtitle.js?v=270',
  './assets/ioshls.js?v=270',
  './assets/audiodsp.js?v=270',
  './assets/cinema-tools.js?v=270',
  './assets/remote.js?v=270',
  './assets/sync.js?v=270',
  './assets/kanju-C7v9K2mP.js?v=270',
  './icons/icon-192.png?v=2',
  './icons/icon-512.png?v=2',
  './icons/apple-touch-icon.png?v=2'
]

function todayImgCache() {
  return 'lumiere-img-v2-' + new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  const curImgCache = todayImgCache()
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== curImgCache).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

/* ---------------- 图片缓存（动态按天分桶 + Opaque 配额保护） ----------------
 * 跨站 opaque 响应在 Chrome/Safari 会按填充体积计入存储配额，因此严格控制单日上限（80 条，
 * 其中 opaque 响应最多 64 条），既保证首屏/详情海报秒开，又不至于撑爆 iOS PWA 配额导致整壳被驱逐。 */
const IMG_MAX = 80
const OPAQUE_MAX = 64
let lastPrunedDay = ''

function isImageReq(req, url) {
  if (req.destination === 'image') return true
  return /\.(?:jpe?g|png|webp|avif|gif)(?:[^a-z0-9]|$)/i.test(url.pathname + url.search)
}

async function pruneOldImgCaches(curBucket) {
  if (lastPrunedDay === curBucket) return
  lastPrunedDay = curBucket
  try {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k.indexOf('lumiere-img-') === 0 && k !== curBucket).map((k) => caches.delete(k)))
  } catch (_) {}
}

async function trimImgCache(cache, cap) {
  try {
    const keys = await cache.keys()
    if (keys.length > cap) {
      const extra = keys.length - cap
      for (let i = 0; i < extra; i++) await cache.delete(keys[i])
    }
  } catch (_) {}
}

async function handleImage(event, url) {
  const bucket = todayImgCache()
  const cache = await caches.open(bucket)
  void pruneOldImgCaches(bucket)
  let hit = null
  try { hit = await cache.match(url.href, { ignoreVary: true }) } catch (_) {}
  if (hit) return hit
  try {
    let res
    try { res = await fetch(event.request) } catch (_) { res = await fetch(url.href, { mode: 'no-cors', credentials: 'omit' }) }
    if (res && (res.ok || res.type === 'opaque')) {
      try {
        const cap = res.type === 'opaque' ? OPAQUE_MAX : IMG_MAX
        const copy = res.clone()
        cache.put(url.href, copy).then(() => trimImgCache(cache, cap)).catch(() => {})
      } catch (_) {}
    }
    return res
  } catch (_) {
    return Response.error()
  }
}

function fetchWithTimeout(req, ms, cacheMode) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    fetch(req.url, { cache: cacheMode, credentials: 'same-origin' }).then(
      (res) => {
        clearTimeout(timer)
        resolve(res)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      }
    )
  })
}

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/watch-api/')) return

  // 海报/封面图片（含跨站图源）：按天缓存优先
  if (isImageReq(req, url)) {
    event.respondWith(handleImage(event, url))
    return
  }
  if (url.origin !== self.location.origin) return

  // 版本清单永远实时请求，不走离线缓存
  if (/\/version\.json$/i.test(url.pathname)) {
    event.respondWith(fetch(req.url, { cache: 'no-store', credentials: 'same-origin' }))
    return
  }

  // 页面导航：网络优先并绕过 HTTP 缓存，离线时回退缓存的 index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req.url, { cache: 'no-store', credentials: 'same-origin' })
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            void caches.open(CACHE).then((c) => c.put('./index.html', copy))
          }
          return res
        })
        .catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./')))
    )
    return
  }

  // 脚本与样式：带 ?v= 版本串的资源不可变，走 Cache-First 秒开；无版本号的走 Network-First
  if (/\.(?:js|css)$/i.test(url.pathname)) {
    if (url.searchParams.has('v')) {
      event.respondWith(
        caches.match(req).then((hit) => {
          if (hit) return hit
          return fetchWithTimeout(req, 12000, 'default').then((res) => {
            if (res.ok) {
              const copy = res.clone()
              void caches.open(CACHE).then((c) => c.put(req, copy))
            }
            return res
          })
        })
      )
      return
    }
    event.respondWith(
      fetchWithTimeout(req, 10000, 'no-store')
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            void caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        })
        .catch(() => caches.match(req))
    )
    return
  }

  // 图标与其他静态资源：缓存优先
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit
      return fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone()
            void caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        })
        .catch(() => caches.match('./index.html'))
    })
  )
})

/* ---------------- Web Push（一起看邀请通知） ---------------- */
self.addEventListener('push', (event) => {
  let d = {}
  try { d = event.data ? event.data.json() : {} } catch (_) { try { d = { body: event.data.text() } } catch (__) {} }
  const title = d.title || '幕境 LUMIÈRE'
  const body = d.body || '你有一条新通知'
  const tag = d.tag || 'cv-notify'
  let safeUrl = './'
  try {
    const parsed = new URL(d.url || './', self.location.origin)
    if (parsed.origin === self.location.origin) safeUrl = parsed.href
  } catch (_) {}
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      renotify: true,
      icon: './icons/icon-192.png?v=2',
      badge: './icons/icon-192.png?v=2',
      data: { url: safeUrl },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  let target = self.location.origin + '/'
  try {
    const parsed = new URL((event.notification.data && event.notification.data.url) || './', self.location.origin)
    if (parsed.origin === self.location.origin) target = parsed.href
  } catch (_) {}
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        try {
          if (c.url && new URL(c.url).origin === self.location.origin) {
            if ('focus' in c) c.focus().catch(() => {})
            if ('navigate' in c) return c.navigate(target).catch(() => {})
            return c
          }
        } catch (_) {}
      }
      if (self.clients.openWindow) return self.clients.openWindow(target)
    })
  )
})
