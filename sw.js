/* 幕境 LUMIÈRE PWA Service Worker：外壳支持云端热更新与离线兜底，采集接口与同源代理走网络 */
const CACHE = 'lumiere-shell-v57'
const SHELL = ['./', './index.html', './offline.html', './manifest.webmanifest', './assets/kanju-C7v9K2mP.js', './assets/watchparty.js', './assets/adfilter.js', './assets/resilience.js', './assets/imgopt.js', './assets/prewarm.js?v=254', './assets/enhance.js?v=254', './assets/subtitle.js?v=254', './assets/ioshls.js?v=254', './assets/sync.js?v=254', './icons/icon-192.png?v=2', './icons/icon-512.png?v=2', './icons/apple-touch-icon.png?v=2']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== IMG_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

/* ---------------- 图片缓存（海报/封面秒开） ----------------
 * 图源大多是跨站直链（snzypic / niuniuzy / 百度图床…），以前是「永远走网络」。
 * 这里按天分桶缓存：同一天内回访、翻页、返回首页直接命中，不再重复下载和建连；
 * 第二天自动换新桶，顺带把失效/坏图清掉。缓存只增不阻塞渲染：命中就返回，没命中就网络拿完再顺手存一份。 */
const IMG_CACHE = 'lumiere-img-v1-' + new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
const IMG_MAX = 220
let imgPruned = false

function isImageReq(req, url) {
  if (req.destination === 'image') return true
  // 预取走 fetch()（destination 为空）：按 URL 判断是不是图片（含百度图床 gimg?fmt=webp&src=...jpg 这种查询串里带后缀的）
  return /\.(?:jpe?g|png|webp|avif|gif)(?:[^a-z0-9]|$)/i.test(url.pathname + url.search)
}

async function pruneOldImgCaches() {
  if (imgPruned) return
  imgPruned = true
  try {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k.indexOf('lumiere-img-') === 0 && k !== IMG_CACHE).map((k) => caches.delete(k)))
  } catch (_) {}
}

async function trimImgCache(cache) {
  try {
    const keys = await cache.keys()
    if (keys.length > IMG_MAX) {
      const extra = keys.length - IMG_MAX
      for (let i = 0; i < extra; i++) await cache.delete(keys[i])
    }
  } catch (_) {}
}

async function handleImage(event, url) {
  const cache = await caches.open(IMG_CACHE)
  void pruneOldImgCaches()
  let hit = null
  try { hit = await cache.match(url.href, { ignoreVary: true }) } catch (_) {}
  if (hit) return hit
  try {
    let res
    try { res = await fetch(event.request) } catch (_) { res = await fetch(url.href, { mode: 'no-cors', credentials: 'omit' }) }
    if (res && (res.ok || res.type === 'opaque')) {
      try {
        const copy = res.clone()
        cache.put(url.href, copy).then(() => trimImgCache(cache)).catch(() => {})
      } catch (_) {}
    }
    return res
  } catch (e) {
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
  if (url.pathname.startsWith('/api/')) return // 同源 /api/proxy 实时穿透，严禁写入离线缓存
  // 海报/封面图片（含跨站图源）：SW 缓存优先，回访 / 翻页 / 返回首页秒开
  if (isImageReq(req, url)) {
    event.respondWith(handleImage(event, url))
    return
  }
  if (url.origin !== self.location.origin) return // 采集站 / 视频流走网络

  // 版本清单永远实时请求，不走离线缓存
  if (/\/version\.json$/i.test(url.pathname)) {
    event.respondWith(fetch(req.url, { cache: 'no-store', credentials: 'same-origin' }))
    return
  }

  // 页面导航：网络优先并绕过浏览器 HTTP 缓存，离线时回退缓存的 index.html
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

  // 脚本与样式：网络优先（12 秒超时回退缓存），保证移动网络下同步更新后 iOS/Android 都能稳定生效
  if (/\.(?:js|css)$/i.test(url.pathname)) {
    event.respondWith(
      fetchWithTimeout(req, 12000, 'no-store')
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
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (_) { try { d = { body: event.data.text() }; } catch (__) {} }
  const title = d.title || '幕境 LUMIÈRE'
  const body = d.body || '你有一条新通知'
  const tag = d.tag || 'cv-notify'
  const url = d.url || './'
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      renotify: true,
      icon: './icons/icon-192.png?v=2',
      badge: './icons/icon-192.png?v=2',
      data: { url },
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  let target = './'
  try { target = new URL((event.notification.data && event.notification.data.url) || './', self.location.origin).href } catch (_) {}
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
