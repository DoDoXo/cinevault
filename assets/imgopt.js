/* 幕境 LUMIÈRE · 图片加载提速（预连接图源 + 空闲预取海报进 Service Worker 缓存）
 * 1) 接口返回里扫出海报域名，提前做 DNS/TLS 预连接，省掉首图建连的 200~500ms
 * 2) 首屏渲染完后，空闲时把后续海报按并发 3 预取进 SW 图片缓存，往下滑 / 翻页直接命中缓存秒开
 * 3) 与 sw.js 配合：所有图片走 SW「缓存优先 + 按天分桶」，回访和返回首页不再重新下载
 */
(() => {
  if (window.__cvImgOpt) return;
  window.__cvImgOpt = true;

  const IMG_EXT = /\.(?:jpe?g|png|webp|avif|gif)(?:[?#]|$)/i;
  const warmed = new Set();
  function preconnect(origin) {
    if (!origin || warmed.has(origin) || origin === location.origin) return;
    warmed.add(origin);
    try {
      const l = document.createElement('link');
      l.rel = 'preconnect';
      l.href = origin;
      document.head.appendChild(l);
    } catch (_) {}
  }

  /* 1) 拦截 fetch 的 JSON 返回，提前预连接图片域名 */
  try {
    const origFetch = window.fetch;
    if (origFetch) {
      window.fetch = function (input, init) {
        const p = origFetch.apply(this, arguments);
        try {
          p.then((res) => {
            try {
              if (!res || !res.ok) return;
              const ct = (res.headers.get('content-type') || '').toLowerCase();
              if (!ct || ct.indexOf('json') < 0) return;
              const len = Number(res.headers.get('content-length') || 0);
              if (len > 3000000) return;
              res.clone().text().then((txt) => {
                if (!txt || txt.length > 1500000) return;
                const s = txt.indexOf('\\/') >= 0 ? txt.replace(/\\\//g, '/') : txt;
                const re = /https?:\/\/[^"'\s<>\\]+?\.(?:jpe?g|png|webp|avif|gif)/gi;
                const hosts = new Set();
                let m;
                while ((m = re.exec(s))) {
                  try { hosts.add(new URL(m[0]).origin); } catch (_) {}
                  if (hosts.size >= 8) break;
                }
                hosts.forEach(preconnect);
              }).catch(() => {});
            } catch (_) {}
          }).catch(() => {});
        } catch (_) {}
        return p;
      };
    }
  } catch (_) {}

  /* 2) 空闲预取后续海报（交给 SW 的图片缓存） */
  const prefetched = new Set();
  const MAX_PREFETCH = 48;
  let timer = null;
  let busy = 0;
  function saveData() {
    try {
      const c = navigator.connection;
      if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return true;
    } catch (_) {}
    return false;
  }
  function onPlayPage() {
    try { return /^#\/play\//.test(location.hash || ''); } catch (_) { return false; }
  }
  function candidates() {
    const seen = new Set();
    const out = [];
    const imgs = document.querySelectorAll('img[src]');
    for (let i = 0; i < imgs.length; i++) {
      const img = imgs[i];
      const src = img.currentSrc || img.src || '';
      if (!src || src.indexOf('data:') === 0 || src.indexOf('blob:') === 0) continue;
      if (seen.has(src)) continue;
      seen.add(src);
      if (img.complete && img.naturalWidth > 0) continue;
      if (!IMG_EXT.test(src)) continue;
      out.push(src);
    }
    return out;
  }
  function pump() {
    if (busy >= 5 || prefetched.size >= MAX_PREFETCH) return;
    if (document.visibilityState !== 'visible' || onPlayPage() || saveData()) return;
    const list = candidates();
    /* 首屏 / 靠前的海报优先预取，并给前几张提升抓取优先级 */
    for (let i = 0; i < list.length; i++) {
      if (i < 4) {
        try {
          const im = Array.prototype.find.call(document.images || [], (x) => (x.currentSrc || x.src) === list[i]);
          if (im && !im.complete) im.fetchPriority = 'high';
        } catch (_) {}
      }
    }
    for (let i = 0; i < list.length; i++) {
      const u = list[i];
      if (prefetched.has(u)) continue;
      if (prefetched.size >= MAX_PREFETCH || busy >= 5) break;
      prefetched.add(u);
      busy++;
      try {
        fetch(u, { mode: 'no-cors', credentials: 'omit' }).catch(() => {}).finally(() => { busy--; });
      } catch (_) {
        busy--;
      }
    }
  }
  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(pump, delay || 320);
  }
  function scanDomHosts() {
    try {
      const imgs = document.querySelectorAll('img[src]');
      for (let i = 0; i < Math.min(imgs.length, 16); i++) {
        const src = imgs[i].currentSrc || imgs[i].src || '';
        if (!src || src.indexOf('data:') === 0 || src.indexOf('blob:') === 0) continue;
        try { preconnect(new URL(src, location.href).origin); } catch (_) {}
      }
    } catch (_) {}
  }
  function start() {
    try {
      scanDomHosts();
      let hostTimer = null;
      const mo = new MutationObserver(() => {
        schedule(300);
        if (!hostTimer) hostTimer = setTimeout(() => { hostTimer = null; scanDomHosts(); }, 180);
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
      window.addEventListener('scroll', () => schedule(180), { passive: true });
      window.addEventListener('hashchange', () => schedule(450));
      schedule(320);
    } catch (_) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();