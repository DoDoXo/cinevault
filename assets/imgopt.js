/* 幕境 LUMIÈRE · 图片加载提速（轻量 DOM 图源预连接 + 克制空闲预取）
 * 1) 仅从已挂载的首屏 <img> 提取图片 CDN 域名做 DNS/TLS 预连接（不再劫持全局 window.fetch 克隆大 JSON）
 * 2) 空闲时低并发（3）预取少量未加载海报（上限 24），避免耗尽 iOS 缓存配额或争抢视频带宽
 */
(() => {
  if (window.__cvImgOpt) return;
  window.__cvImgOpt = true;

  const IMG_EXT = /\.(?:jpe?g|png|webp|avif|gif)(?:[?#]|$)/i;
  const warmed = new Set();
  const MAX_PRECONNECT = 10;
  function preconnect(origin) {
    if (!origin || warmed.has(origin) || warmed.size >= MAX_PRECONNECT || origin === location.origin) return;
    try {
      const u = new URL(origin);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return;
    } catch (_) { return; }
    warmed.add(origin);
    try {
      const l = document.createElement('link');
      l.rel = 'preconnect';
      l.href = origin;
      document.head.appendChild(l);
    } catch (_) {}
  }

  const prefetched = new Set();
  const MAX_PREFETCH = 24;
  let timer = null;
  let busy = 0;

  function saveData() {
    try {
      const c = navigator.connection;
      if (c && (c.saveData || /(^|-)2g$|(^|-)3g$/.test(c.effectiveType || ''))) return true;
    } catch (_) {}
    return false;
  }
  function onPlayPage() {
    try { return /^#\/play\//.test(location.hash || ''); } catch (_) { return false; }
  }
  function scanAndCollect() {
    const seen = new Set();
    const out = [];
    const imgs = document.querySelectorAll('img[src]');
    const scanLimit = Math.min(imgs.length, 32);
    for (let i = 0; i < scanLimit; i++) {
      const img = imgs[i];
      const src = img.currentSrc || img.src || '';
      if (!src || src.indexOf('data:') === 0 || src.indexOf('blob:') === 0) continue;
      if (warmed.size < MAX_PRECONNECT) {
        try { preconnect(new URL(src, location.href).origin); } catch (_) {}
      }
      if (seen.has(src)) continue;
      seen.add(src);
      if (img.complete && img.naturalWidth > 0) continue;
      if (!IMG_EXT.test(src)) continue;
      out.push({ url: src, el: img });
    }
    return out;
  }
  function pump() {
    if (busy >= 3 || prefetched.size >= MAX_PREFETCH) return;
    if (document.visibilityState !== 'visible' || onPlayPage() || saveData()) return;
    const list = scanAndCollect();
    for (let i = 0; i < Math.min(4, list.length); i++) {
      try { if (!list[i].el.complete) list[i].el.fetchPriority = 'high'; } catch (_) {}
    }
    for (let i = 0; i < list.length; i++) {
      const u = list[i].url;
      if (prefetched.has(u)) continue;
      if (prefetched.size >= MAX_PREFETCH || busy >= 3) break;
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
    timer = setTimeout(pump, delay || 360);
  }
  function start() {
    try {
      scanAndCollect();
      window.addEventListener('scroll', () => schedule(280), { passive: true });
      window.addEventListener('cv:route', () => schedule(480));
      window.addEventListener('hashchange', () => schedule(480));
      schedule(420);
    } catch (_) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
