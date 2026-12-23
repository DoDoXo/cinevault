/* 幕境 LUMIÈRE PWA Service Worker：外壳支持云端热更新与离线兜底，采集接口与同源代理走网络 */
const CACHE = 'lumiere-shell-v50'
const SHELL = ['./', './index.html', './offline.html', './manifest.webmanifest', './assets/kanju-C7v9K2mP.js', './assets/watchparty.js', './assets/adfilter.js', './assets/resilience.js', './icons/icon-192.png?v=2', './icons/icon-512.png?v=2', './icons/apple-touch-icon.png?v=2']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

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
  if (url.origin !== self.location.origin) return // 采集站 / 图片 / 视频走网络
  if (url.pathname.startsWith('/api/')) return // 同源 /api/proxy 实时穿透，严禁写入离线缓存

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
