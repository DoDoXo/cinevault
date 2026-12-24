/* 幕境 LUMIÈRE · 详情页起播预热（点进播放器即起播）
 * 1) 详情数据一返回，就提前解析首集 m3u8 主列表 → 选出最高画质媒体流，并缓存解析结果
 * 2) 播放器挂载时直接命中缓存，不再等 1~3 次跨域 m3u8 探测（安卓原生桥 / 代理回退）
 * 3) 顺手预连接媒体流与分片 CDN 域名，减少 TLS 握手等待
 * 4) 与 imgopt.js 的图片预热互不干扰；任何失败静默降级，不影响正常播放
 */
(() => {
  if (window.__cvPrewarm) return;
  window.__cvPrewarm = true;

  const SS_KEY = 'cv.peakCache.v1';
  const TTL = 20 * 60 * 1000;
  const MAX_ENTRIES = 40;
  const cache = new Map();      // url -> { at, info }
  const inflight = new Map();   // url -> Promise<info|null>
  const seenDetail = new Set();

  function loadCache() {
    try {
      const raw = sessionStorage.getItem(SS_KEY);
      if (!raw) return;
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return;
      const now = Date.now();
      Object.keys(obj).forEach((k) => {
        const e = obj[k];
        if (e && e.info && now - (e.at || 0) < TTL && cache.size < MAX_ENTRIES) cache.set(k, e);
      });
    } catch (_) {}
  }
  let saveTimer = null;
  function saveCache() {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      try {
        const now = Date.now();
        const arr = [];
        cache.forEach((e, k) => { if (now - e.at < TTL) arr.push([k, e]); });
        arr.sort((a, b) => b[1].at - a[1].at);
        const out = {};
        arr.slice(0, MAX_ENTRIES).forEach(([k, e]) => { out[k] = e; });
        sessionStorage.setItem(SS_KEY, JSON.stringify(out));
      } catch (_) {}
    }, 400);
  }

  const warmedOrigins = new Set();
  function addPreconnect(origin) {
    if (!origin || warmedOrigins.has(origin) || origin === location.origin) return;
    try {
      const u = new URL(origin);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return;
    } catch (_) { return; }
    warmedOrigins.add(origin);
    try {
      const l = document.createElement('link');
      l.rel = 'preconnect';
      l.href = origin;
      l.crossOrigin = '';
      document.head.appendChild(l);
    } catch (_) {}
  }

  function timeoutSignal(ms) {
    try { return AbortSignal.timeout(ms); } catch (_) {}
    try {
      const c = new AbortController();
      setTimeout(() => { try { c.abort(); } catch (_) {} }, ms);
      return c.signal;
    } catch (_) { return undefined; }
  }

  function proxyBase() {
    try {
      if (/(\.pages\.dev|^yingxia\.cc\.cd)$/i.test(location.hostname)) return '/api/proxy?url=';
    } catch (_) {}
    return '/api/proxy?url=';
  }
  const PROXY = proxyBase();

  async function fetchText(u, ms) {
    try {
      const r = await fetch(u, { signal: timeoutSignal(ms), credentials: 'omit' });
      if (r.ok) return await r.text();
    } catch (_) {}
    return '';
  }

  /* 与播放器 resolvePeakHlsInfo 相同的选流规则：最高分辨率 / 码率优先，最多递归 3 层 */
  async function resolveInfo(url, depth = 0) {
    if (!/^https?:\/\//i.test(url) || !/m3u8/i.test(url) || depth > 3) return null;
    let txt = await fetchText(url, 1500);
    if (!txt || !/#EXTM3U/i.test(txt)) {
      txt = await fetchText(PROXY + encodeURIComponent(url), 2400);
    }
    if (!txt || !/#EXTM3U/i.test(txt)) return null;
    const hasExtAudio = /#EXT-X-MEDIA:[^\r\n]*TYPE=AUDIO[^\r\n]*URI=/i.test(txt);
    const hasByteRangePng = /#EXT-X-BYTERANGE:/i.test(txt) && /\.(?:png|jpg|jpeg|webp|gif|bmp)(\?|$)/im.test(txt);
    if (!/#EXT-X-STREAM-INF/i.test(txt)) {
      return {
        url,
        hasExtAudio,
        hasByteRangePng,
        isMedia: /#EXTINF:/i.test(txt),
        _mediaText: txt,
        _mediaUrl: url,
      };
    }
    const lines = txt.split(/\r?\n/);
    let bestUrl = '';
    let bestScore = -1;
    for (let k = 0; k < lines.length; k++) {
      if (!/^#EXT-X-STREAM-INF:/i.test(lines[k])) continue;
      const inf = lines[k];
      let next = '';
      for (let m = k + 1; m < lines.length; m++) {
        const ln = lines[m].trim();
        if (!ln) continue;
        if (ln.startsWith('#')) {
          if (/^#EXT-X-STREAM-INF:/i.test(ln)) break;
          continue;
        }
        next = ln;
        break;
      }
      if (!next) continue;
      const rm = /RESOLUTION\s*=\s*(\d{3,4})\s*[x×]\s*(\d{3,4})/i.exec(inf);
      const bm = /(?:AVERAGE-)?BANDWIDTH\s*=\s*(\d+)/i.exec(inf);
      const w0 = rm ? Number(rm[1]) : 0;
      const h0 = rm ? Number(rm[2]) : 0;
      const bw0 = bm ? Number(bm[1]) : 0;
      const full1080 = (w0 >= 1900 && h0 >= 1060) || (h0 >= 1900 && w0 >= 1060);
      const is4k = (w0 >= 3800 && h0 >= 2100) || (h0 >= 3800 && w0 >= 2100);
      const sc = (is4k ? 4e12 : full1080 ? 2e12 : 0) + w0 * h0 * 1e3 + Math.max(w0, h0) * 1e5 + (bw0 >= 100000 ? bw0 : 0);
      if (sc > bestScore) {
        bestScore = sc;
        try { bestUrl = new URL(next, url).href; } catch (_) { bestUrl = next; }
      }
    }
    if (!bestUrl || bestUrl === url) {
      return { url, hasExtAudio, hasByteRangePng, isMedia: false, _mediaText: '', _mediaUrl: url };
    }
    if (hasExtAudio) {
      return { url, hasExtAudio: true, hasByteRangePng, isMedia: false, _mediaText: '', _mediaUrl: url };
    }
    const deeper = await resolveInfo(bestUrl, depth + 1);
    if (!deeper) {
      return { url: bestUrl, hasExtAudio: false, hasByteRangePng, isMedia: true, _mediaText: '', _mediaUrl: bestUrl };
    }
    return {
      url: deeper.url || bestUrl,
      hasExtAudio: deeper.hasExtAudio,
      hasByteRangePng: deeper.hasByteRangePng,
      isMedia: deeper.isMedia || true,
      _mediaText: deeper._mediaText || '',
      _mediaUrl: deeper._mediaUrl || deeper.url || bestUrl,
    };
  }

  function usable(info, srcUrl) {
    if (!info) return false;
    return !!(info.isMedia || info.hasExtAudio || (info.url && info.url !== srcUrl));
  }

  function store(url, info) {
    if (!usable(info, url)) return;
    cache.set(url, { at: Date.now(), info });
    if (cache.size > MAX_ENTRIES) {
      let oldestKey = null;
      let oldestAt = Infinity;
      cache.forEach((e, k) => { if (e.at < oldestAt) { oldestAt = e.at; oldestKey = k; } });
      if (oldestKey) cache.delete(oldestKey);
    }
    saveCache();
  }

  const segWarmed = new Set();
  function warmFirstSegment(segUrl) {
    try {
      if (!/^https?:\/\//i.test(segUrl) || segWarmed.has(segUrl)) return;
      if (/^#\/play\//.test(location.hash || '')) return; // 已在播放页就不重复占用带宽
      const c = navigator.connection;
      if (c && (c.saveData || /(^|-)2g$|(^|-)3g$/.test(c.effectiveType || ''))) return;
      segWarmed.add(segUrl);
      setTimeout(() => {
        try {
          fetch(segUrl, { mode: 'no-cors', credentials: 'omit', headers: { Range: 'bytes=0-131071' }, signal: timeoutSignal(3500) }).catch(() => {});
        } catch (_) {}
      }, 650);
    } catch (_) {}
  }

  function warm(url) {
    if (!/^https?:\/\//i.test(url) || !/m3u8/i.test(url)) return null;
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.info);
    const running = inflight.get(url);
    if (running) return running;
    try { addPreconnect(new URL(url).origin); } catch (_) {}
    const p = resolveInfo(url, 0).then((raw) => {
      if (!usable(raw, url)) return null;
      try { addPreconnect(new URL(raw.url).origin); } catch (_) {}
      try { if (raw._mediaUrl) addPreconnect(new URL(raw._mediaUrl).origin); } catch (_) {}
      /* 预连接分片 CDN，并在详情页空闲时低优先级预热首段前 128KB，点进播放器更快出画面 */
      try {
        if (raw._mediaText && raw._mediaUrl) {
          const ls = raw._mediaText.split(/\r?\n/);
          for (let i = 0; i < ls.length; i++) {
            const ln = ls[i].trim();
            if (!ln || ln.startsWith('#')) continue;
            const seg = new URL(ln, raw._mediaUrl).href;
            addPreconnect(new URL(seg).origin);
            warmFirstSegment(seg);
            break;
          }
        }
      } catch (_) {}
      const clean = {
        url: raw.url,
        hasExtAudio: !!raw.hasExtAudio,
        hasByteRangePng: !!raw.hasByteRangePng,
        isMedia: !!raw.isMedia,
      };
      store(url, clean);
      return clean;
    }).catch(() => null).then((r) => {
      inflight.delete(url);
      return r;
    });
    inflight.set(url, p);
    return p;
  }

  /* 播放器调用：同步命中缓存 / 复用进行中的预热请求 / 未命中返回 null 由播放器自行解析 */
  window.__cvPeakCacheGet = function (url) {
    const e = cache.get(url);
    if (!e) return null;
    if (Date.now() - e.at > TTL) {
      cache.delete(url);
      return null;
    }
    return e;
  };
  window.__cvPeakCacheSet = function (url, info) {
    try {
      if (!usable(info, url)) return;
      store(url, { url: info.url || url, hasExtAudio: !!info.hasExtAudio, hasByteRangePng: !!info.hasByteRangePng, isMedia: !!info.isMedia });
    } catch (_) {}
  };
  window.__cvPeakPending = function (url) {
    const p = inflight.get(url);
    if (!p) return null;
    return p;
  };
  window.__cvPrewarmUrl = warm;

  /* 详情数据到达后：预热第 1 线路前 2 集 + 其余线路第 1 集（最多 4 个，串行并发 2） */
  const queue = [];
  let active = 0;
  function drain() {
    while (active < 2 && queue.length) {
      const u = queue.shift();
      active++;
      warm(u).finally(() => { active--; drain(); });
    }
  }
  function enqueue(u) {
    if (!u || typeof u !== 'string' || queue.indexOf(u) >= 0) return;
    if (queue.length >= 12) return;
    queue.push(u);
  }
  window.__cvPrewarmDetail = function (detail) {
    try {
      if (!detail || !Array.isArray(detail.lines) || !detail.lines.length) return;
      const urls = [];
      const l0 = detail.lines[0];
      if (l0 && Array.isArray(l0.episodes)) {
        for (let i = 0; i < Math.min(2, l0.episodes.length); i++) {
          if (l0.episodes[i] && l0.episodes[i].url) urls.push(l0.episodes[i].url);
        }
      }
      for (let k = 1; k < Math.min(detail.lines.length, 4); k++) {
        const ep = detail.lines[k] && detail.lines[k].episodes && detail.lines[k].episodes[0];
        if (ep && ep.url) urls.push(ep.url);
      }
      urls.forEach((u) => {
        if (!/^https?:\/\//i.test(u) || !/m3u8/i.test(u)) return;
        const key = u.length + '|' + u.slice(0, 64) + '|' + u.slice(-48);
        if (seenDetail.has(key)) return;
        seenDetail.add(key);
        enqueue(u);
        if (seenDetail.size > 80) seenDetail.clear();
      });
      if (queue.length) {
        /* 立即开跑：从首页「立即观看」直达播放页时，播放器可直接复用在途预热请求 */
        const kick = () => { try { drain(); } catch (_) {} };
        setTimeout(kick, 0);
      }
    } catch (_) {}
  };

  loadCache();
})();