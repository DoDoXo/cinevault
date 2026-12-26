/* 幕境 LUMIÈRE · Vision T4 Bridge v1 扩展源消费端
 * 完整兼容 sunweike/VisionMPV 开源伴随插件规范（plugins/VISION_T4_BRIDGE_SPEC.md）：
 * - 受信任主机白名单 + 48 位令牌隔离（严禁向非登记主机泄漏令牌）
 * - 支持扫码配对 JSON（vision-t4-bridge v1）或手动登记 origin + token
 * - 完整实现 /health、/config、/spider/<siteKey>（home/category/search/detail/play）
 * - Android App 内自动走 NativeUi.httpRequest 打通局域网 http://192.168.x.x:17900
 */
(function () {
  'use strict';
  if (window.__cvT4) return;

  var LS_BRIDGES = 'cv.t4.bridges.v1';
  var LS_SITES = 'cv.sites';
  var NSFW_RE = /伦理|福利|写真|成人|里番|18\+|情色|两性|热舞/i;

  function safeParse(raw, dft) {
    try { var v = JSON.parse(raw); return v == null ? dft : v; } catch (_) { return dft; }
  }

  function normOrigin(raw) {
    try {
      var u = new URL(String(raw || '').trim());
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.origin;
    } catch (_) {
      return '';
    }
  }

  function isPrivateHost(host) {
    var h = String(host || '').toLowerCase();
    return h === 'localhost' || h === '127.0.0.1' || h === '::1' ||
      /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      /^169\.254\./.test(h) || /\.local$/.test(h);
  }

  function getBridges() {
    var list = safeParse(localStorage.getItem(LS_BRIDGES), []);
    return Array.isArray(list) ? list.filter(function (x) { return x && x.origin; }) : [];
  }

  function saveBridges(list) {
    try { localStorage.setItem(LS_BRIDGES, JSON.stringify(list)); } catch (_) {}
  }

  function upsertBridge(entry) {
    var origin = normOrigin(entry && entry.origin);
    if (!origin) throw new Error('无效的 T4 Bridge 地址');
    var token = String((entry && entry.token) || '').trim();
    var list = getBridges().filter(function (x) { return x.origin !== origin; });
    var rec = {
      origin: origin,
      token: token,
      label: String((entry && entry.label) || new URL(origin).host).slice(0, 48),
      runtime: String((entry && entry.runtime) || 'custom'),
      capabilities: Array.isArray(entry && entry.capabilities) ? entry.capabilities : [],
      sitesCount: Number(entry && entry.sitesCount) || 0,
      addedAt: Date.now()
    };
    list.unshift(rec);
    saveBridges(list);
    return rec;
  }

  function removeBridge(origin) {
    var norm = normOrigin(origin) || origin;
    saveBridges(getBridges().filter(function (x) { return x.origin !== norm; }));
  }

  function tokenForUrl(url) {
    var orig = normOrigin(url);
    if (!orig) return '';
    var list = getBridges();
    for (var i = 0; i < list.length; i++) {
      if (list[i].origin === orig) return list[i].token || '';
    }
    return '';
  }

  function parsePairingJson(raw) {
    var obj = typeof raw === 'string' ? JSON.parse(raw.trim()) : raw;
    if (!obj || typeof obj !== 'object') throw new Error('配对 JSON 格式不正确');
    if (obj.type && obj.type !== 'vision-t4-bridge') throw new Error('不是 vision-t4-bridge 配对载荷');
    var origin = normOrigin(obj.origin || obj.configUrl);
    if (!origin) throw new Error('缺少有效的 origin 地址');
    return {
      origin: origin,
      configUrl: obj.configUrl ? String(obj.configUrl) : (origin + '/config'),
      token: String(obj.token || '').trim()
    };
  }

  function b64uEnc(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function b64uDec(str) {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    var pad = s + '='.repeat((4 - (s.length % 4)) % 4);
    var bin = atob(pad);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function buildUrl(base, params) {
    var u = new URL(base);
    if (params) {
      Object.keys(params).forEach(function (k) {
        if (params[k] != null && params[k] !== '') u.searchParams.set(k, String(params[k]));
      });
    }
    return u.toString();
  }

  async function t4FetchJson(url, opts) {
    opts = opts || {};
    var timeout = Math.max(2000, Math.min(20000, Number(opts.timeout) || 8000));
    var token = opts.token != null ? String(opts.token) : tokenForUrl(url);
    var headers = Object.assign({ Accept: 'application/json' }, opts.headers || {});
    if (token) {
      // 严格仅向对应登记主机发送令牌
      headers['X-Vision-Bridge-Token'] = token;
      headers['Authorization'] = 'Bearer ' + token;
    }

    // 1) Android / iOS Capacitor 原生通道（支持局域网 http://192.168.x.x:17900）
    try {
      var cap = window.Capacitor;
      var isNat = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
      var nu = cap && cap.Plugins && cap.Plugins.NativeUi;
      if (isNat && nu && typeof nu.httpRequest === 'function') {
        var r = await nu.httpRequest({ method: 'GET', url: url, headers: headers, timeout: timeout });
        if (r.status === 401) throw new Error('T4 令牌无效（HTTP 401）');
        if (r.status >= 400) throw new Error('HTTP ' + r.status);
        return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      }
    } catch (e) {
      if (e && /401|HTTP \d/.test(String(e.message || ''))) throw e;
    }

    // 2) Web 直接 fetch（局域网 / HTTPS CORS 允许时）
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, timeout) : null;
    try {
      var res = await fetch(url, { method: 'GET', headers: headers, signal: ctrl ? ctrl.signal : undefined });
      if (timer) clearTimeout(timer);
      if (res.status === 401) throw new Error('T4 令牌无效（HTTP 401）');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (err) {
      if (timer) clearTimeout(timer);
      // 仅对公网 HTTPS 地址尝试同源代理回退（私网地址严禁发往公网代理，避免 SSRF 与泄露局域网令牌）
      try {
        var parsed = new URL(url);
        if (parsed.protocol === 'https:' && !isPrivateHost(parsed.hostname) && !token) {
          var px = (/(\.pages\.dev|^yingxia\.cc\.cd)$/i.test(location.hostname) ? '/api/proxy?url=' : 'https://yingxia.cc.cd/api/proxy?url=') + encodeURIComponent(url);
          var r2 = await fetch(px);
          if (r2.ok) return await r2.json();
        }
      } catch (_) {}
      throw err;
    }
  }

  function mapVod(raw, site) {
    if (!raw) return null;
    var id = String(raw.vod_id != null ? raw.vod_id : (raw.id != null ? raw.id : '')).trim();
    var name = String(raw.vod_name || raw.name || '').trim();
    if (!id || !name) return null;
    var typeName = String(raw.type_name || raw.typeName || '').trim();
    if (NSFW_RE.test(typeName)) return null;
    return {
      siteId: site.id,
      siteName: site.name,
      vodId: id,
      name: name,
      pic: String(raw.vod_pic || raw.pic || ''),
      remarks: String(raw.vod_remarks || raw.remarks || ''),
      year: String(raw.vod_year || raw.year || ''),
      area: String(raw.vod_area || raw.area || ''),
      typeName: typeName,
      score: String(raw.vod_score || raw.vod_douban_score || ''),
      actors: String(raw.vod_actor || ''),
      director: String(raw.vod_director || ''),
      content: String(raw.vod_content || raw.vod_blurb || '').replace(/<[^>]+>/g, '').trim()
    };
  }

  function parsePlayLines(raw, site) {
    var froms = String(raw.vod_play_from || '默认线路').split('$$$');
    var urls = String(raw.vod_play_url || '').split('$$$');
    var lines = [];
    for (var i = 0; i < urls.length; i++) {
      var flag = (froms[i] || ('线路 ' + (i + 1))).trim();
      var segs = String(urls[i] || '').split('#').filter(Boolean);
      var eps = [];
      for (var k = 0; k < segs.length; k++) {
        var pair = segs[k].split('$');
        var epName = pair.length >= 2 ? pair[0].trim() : ('第' + (k + 1) + '集');
        var rawUrl = (pair.length >= 2 ? pair.slice(1).join('$') : pair[0]).trim();
        if (!rawUrl) continue;
        // 若已是直链且不需要二次解析则直接使用；否则包装成 t4play:// 延迟调用 ?play=&flag=
        var directHttp = /^https?:\/\/.+\.(?:m3u8|mp4|mkv|flv|ts|webm)(?:\?|#|$)/i.test(rawUrl);
        var playUrl = directHttp ? rawUrl : ('t4play://' + b64uEnc(JSON.stringify({ api: site.api, id: rawUrl, flag: flag })));
        eps.push({ name: epName || ('第' + (k + 1) + '集'), url: playUrl });
      }
      if (eps.length) lines.push({ name: flag, episodes: eps });
    }
    return lines;
  }

  async function health(origin, token) {
    var orig = normOrigin(origin);
    if (!orig) throw new Error('地址格式不正确（需 http:// 或 https://）');
    var d = await t4FetchJson(orig + '/health', { token: token, timeout: 6000 });
    if (!d || d.ok !== true) throw new Error('不是有效的 Vision T4 Bridge 服务');
    return d;
  }

  async function fetchConfig(origin, token) {
    var orig = normOrigin(origin);
    if (!orig) throw new Error('地址格式不正确');
    var d = await t4FetchJson(orig + '/config', { token: token, timeout: 8000 });
    var rawSites = Array.isArray(d && d.sites) ? d.sites : [];
    return rawSites.filter(function (s) {
      return s && (Number(s.type) === 4 || /\/spider\//i.test(String(s.api || '')));
    }).map(function (s) {
      var api = String(s.api || '').trim();
      if (api && api.charAt(0) === '/') api = orig + api;
      else if (!/^https?:\/\//i.test(api) && s.key) api = orig + '/spider/' + encodeURIComponent(s.key);
      return {
        id: 't4_' + String(s.key || Math.random().toString(36).slice(2, 8)).replace(/[^a-zA-Z0-9_-]/g, '_'),
        name: '[T4] ' + String(s.name || s.key || 'T4 源'),
        api: api,
        enabled: true,
        kind: 't4',
        quality: '4K'
      };
    });
  }

  async function importBridgeToSites(origin, token) {
    var h = await health(origin, token);
    var rec = upsertBridge({
      origin: origin,
      token: token,
      runtime: h.runtime,
      capabilities: h.capabilities,
      sitesCount: h.sitesCount
    });
    var t4Sites = await fetchConfig(rec.origin, rec.token);
    if (!t4Sites.length) return { bridge: rec, imported: 0, sites: [] };
    var cur = safeParse(localStorage.getItem(LS_SITES), []);
    if (!Array.isArray(cur)) cur = [];
    var byApi = {};
    cur.forEach(function (s) { if (s && s.api) byApi[s.api] = true; });
    var added = 0;
    t4Sites.forEach(function (s) {
      if (!byApi[s.api]) {
        cur.unshift(s);
        byApi[s.api] = true;
        added++;
      }
    });
    try { localStorage.setItem(LS_SITES, JSON.stringify(cur)); } catch (_) {}
    try { window.dispatchEvent(new CustomEvent('cv:sites-updated', { detail: { sites: cur } })); } catch (_) {}
    return { bridge: rec, imported: added, total: t4Sites.length, sites: t4Sites };
  }

  async function cats(site) {
    var d = await t4FetchJson(buildUrl(site.api, { filter: 'true' }), { timeout: 6000 });
    var arr = Array.isArray(d && d.class) ? d.class : [];
    return arr.map(function (c) {
      return { id: String(c.type_id != null ? c.type_id : c.id || ''), pid: '0', name: String(c.type_name || c.name || '').trim() };
    }).filter(function (c) { return c.id && c.name && !NSFW_RE.test(c.name); });
  }

  async function list(site, pg, tid, timeout) {
    var params = tid ? { t: tid, pg: pg || 1 } : { filter: 'true' };
    var d = await t4FetchJson(buildUrl(site.api, params), { timeout: timeout || 6500 });
    var arr = Array.isArray(d && d.list) ? d.list : [];
    return arr.map(function (x) { return mapVod(x, site); }).filter(Boolean);
  }

  async function search(site, kw, timeout) {
    var d = await t4FetchJson(buildUrl(site.api, { wd: kw, pg: 1, quick: 'true' }), { timeout: timeout || 4500 });
    var arr = Array.isArray(d && d.list) ? d.list : [];
    return arr.map(function (x) { return mapVod(x, site); }).filter(Boolean);
  }

  async function detail(site, ids) {
    var d = await t4FetchJson(buildUrl(site.api, { ids: ids }), { timeout: 8000 });
    var raw = Array.isArray(d && d.list) ? d.list[0] : (d && d.vod_id ? d : null);
    if (!raw) return null;
    var base = mapVod(raw, site);
    if (!base) return null;
    base.lines = parsePlayLines(raw, site);
    return base;
  }

  async function resolvePlay(t4playUrl) {
    var payload = JSON.parse(b64uDec(String(t4playUrl || '').replace(/^t4play:\/\//i, '')));
    if (!payload || !payload.api || !payload.id) throw new Error('无效的 t4play 载荷');
    var d = await t4FetchJson(buildUrl(payload.api, { play: payload.id, flag: payload.flag || '' }), { timeout: 10000 });
    var realUrl = String((d && d.url) || '').trim();
    if (!realUrl) throw new Error('T4 源未返回有效播放地址');
    var hdrs = (d && (d.header || d.headers)) || {};
    if (typeof hdrs === 'string') { try { hdrs = JSON.parse(hdrs); } catch (_) { hdrs = {}; } }
    return {
      url: realUrl,
      headers: hdrs && typeof hdrs === 'object' ? hdrs : {},
      isHls: /\.m3u8(\?|#|$)/i.test(realUrl) || /\/m3u8\//i.test(realUrl)
    };
  }

  async function ping(site) {
    var t0 = Date.now();
    await t4FetchJson(buildUrl(site.api, { filter: 'true' }), { timeout: 6000 });
    return Date.now() - t0;
  }

  /* ---------------- 设置页注入：Vision T4 扩展源桥卡片 ---------------- */
  function renderBridgeList(box) {
    if (!box) return;
    var list = getBridges();
    box.textContent = '';
    if (!list.length) {
      var empty = document.createElement('div');
      empty.className = 'faint';
      empty.style.fontSize = '12px';
      empty.textContent = '尚未登记 T4 伴随桥（可运行 VisionMPV 开源 spider-companion 或 android-spider-bridge 后导入）';
      box.appendChild(empty);
      return;
    }
    list.forEach(function (b) {
      var row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);margin-top:6px';
      var info = document.createElement('div');
      info.style.cssText = 'flex:1;min-width:0';
      var title = document.createElement('div');
      title.style.cssText = 'font-size:12.5px;font-weight:600;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      title.textContent = b.origin + (b.runtime ? ' · ' + b.runtime : '');
      var sub = document.createElement('div');
      sub.style.cssText = 'font-size:11px;color:#93a0b5;margin-top:2px';
      sub.textContent = '能力：' + ((b.capabilities && b.capabilities.join('/')) || 't4') + (b.token ? ' · 已配令牌' : ' · 无令牌');
      info.appendChild(title);
      info.appendChild(sub);
      var reBtn = document.createElement('button');
      reBtn.type = 'button';
      reBtn.className = 'btn btn-ghost btn-sm';
      reBtn.textContent = '同步源';
      reBtn.addEventListener('click', function () {
        reBtn.disabled = true;
        reBtn.textContent = '同步中…';
        importBridgeToSites(b.origin, b.token).then(function (res) {
          reBtn.textContent = '+' + res.imported + ' 源';
          setTimeout(function () { reBtn.disabled = false; reBtn.textContent = '同步源'; }, 1800);
        }).catch(function () {
          reBtn.textContent = '失败';
          setTimeout(function () { reBtn.disabled = false; reBtn.textContent = '同步源'; }, 1800);
        });
      });
      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-ghost btn-sm';
      delBtn.style.color = '#ffb4b4';
      delBtn.textContent = '移除';
      delBtn.addEventListener('click', function () {
        removeBridge(b.origin);
        renderBridgeList(box);
      });
      row.appendChild(info);
      row.appendChild(reBtn);
      row.appendChild(delBtn);
      box.appendChild(row);
    });
  }

  function injectSettingsCard() {
    try {
      if (location.hash.indexOf('#/settings') !== 0) return;
      if (document.getElementById('cvt4-group')) return;
      var titles = document.querySelectorAll('.g-title');
      var anchor = null;
      for (var i = 0; i < titles.length; i++) {
        if ((titles[i].textContent || '').indexOf('订阅管理') >= 0) { anchor = titles[i]; break; }
      }
      if (!anchor || !anchor.parentElement || !anchor.parentElement.parentElement) return;
      var group = anchor.parentElement;
      var wrap = document.createElement('div');
      wrap.className = 'settings-group';
      wrap.id = 'cvt4-group';
      wrap.innerHTML =
        '<div class="g-title"><span>Vision T4 扩展源桥（兼容 VisionMPV 插件）</span><span class="faint" style="font-weight:500;letter-spacing:0">T4 v1</span></div>' +
        '<div class="glass-panel settings-card">' +
          '<div class="set-row" style="flex-direction:column;align-items:stretch;gap:8px">' +
            '<div class="lbl"><b>登记伴随桥接服务</b><span>粘贴 VisionMPV 配对二维码 JSON，或直接填局域网地址（如 http://192.168.1.10:17900）与 48 位令牌</span></div>' +
            '<input class="input" id="cvt4-origin" placeholder="地址或直接粘贴配对 JSON" autocomplete="off" autocapitalize="off" spellcheck="false" />' +
            '<div style="display:flex;gap:8px">' +
              '<input class="input" id="cvt4-token" type="password" placeholder="访问令牌（X-Vision-Bridge-Token，可选）" autocomplete="off" style="flex:1;min-width:0" />' +
              '<button type="button" class="btn btn-primary btn-sm" id="cvt4-add">探活并导入</button>' +
            '</div>' +
            '<div id="cvt4-msg" class="faint" style="font-size:12px"></div>' +
            '<div id="cvt4-list"></div>' +
          '</div>' +
          '<div class="set-row">' +
            '<div class="lbl"><b>片源体检与冷却重置</b><span>清除所有片源超时冷却记录，重新对已启用站点测速</span></div>' +
            '<button type="button" class="btn btn-ghost btn-sm" id="cvt4-reset-health">重置测速</button>' +
          '</div>' +
        '</div>';
      group.parentElement.insertBefore(wrap, group);
      var origEl = wrap.querySelector('#cvt4-origin');
      var tokEl = wrap.querySelector('#cvt4-token');
      var msgEl = wrap.querySelector('#cvt4-msg');
      var listEl = wrap.querySelector('#cvt4-list');
      renderBridgeList(listEl);

      wrap.querySelector('#cvt4-add').addEventListener('click', function () {
        var raw = (origEl.value || '').trim();
        var tok = (tokEl.value || '').trim();
        if (!raw) { msgEl.style.color = '#ff9c9c'; msgEl.textContent = '请先填写 T4 Bridge 地址或粘贴配对 JSON'; return; }
        var origin = raw;
        if (raw.charAt(0) === '{') {
          try {
            var parsed = parsePairingJson(raw);
            origin = parsed.origin;
            if (parsed.token) { tok = parsed.token; tokEl.value = tok; }
            origEl.value = origin;
          } catch (e) {
            msgEl.style.color = '#ff9c9c';
            msgEl.textContent = '配对 JSON 解析失败：' + e.message;
            return;
          }
        }
        msgEl.style.color = '#e8edf7';
        msgEl.textContent = '正在探活 /health 并拉取 /config…';
        importBridgeToSites(origin, tok).then(function (res) {
          msgEl.style.color = '#8ee6b0';
          msgEl.textContent = '连接成功（' + (res.bridge.runtime || 't4') + '），共发现 ' + (res.total || 0) + ' 个源，新增导入 ' + res.imported + ' 个！';
          renderBridgeList(listEl);
        }).catch(function (e) {
          msgEl.style.color = '#ff9c9c';
          msgEl.textContent = '连接失败：' + ((e && e.message) || '请确认局域网共享已开启且令牌正确');
        });
      });

      wrap.querySelector('#cvt4-reset-health').addEventListener('click', function () {
        try { localStorage.removeItem('cv.siteHealth.v1'); } catch (_) {}
        try {
          Object.keys(localStorage).filter(function (k) { return k.indexOf('cv.homeFeed') === 0; }).forEach(function (k) { localStorage.removeItem(k); });
        } catch (_) {}
        msgEl.style.color = '#8ee6b0';
        msgEl.textContent = '已清除所有片源冷却与首页缓存，返回首页将重新并发测速。';
      });
    } catch (_) {}
  }

  var moActive = false;
  var mo = new MutationObserver(function () {
    if (mo._t) return;
    mo._t = setTimeout(function () {
      mo._t = 0;
      injectSettingsCard();
      if (document.getElementById('cvt4-group') && moActive) {
        try { mo.disconnect(); moActive = false; } catch (_) {}
      }
    }, 120);
  });
  function onRoute() {
    if (location.hash.indexOf('#/settings') === 0) {
      injectSettingsCard();
      if (!document.getElementById('cvt4-group') && !moActive && document.body) {
        try { mo.observe(document.body, { childList: true, subtree: true }); moActive = true; } catch (_) {}
      }
    } else if (moActive) {
      try { mo.disconnect(); moActive = false; } catch (_) {}
    }
  }
  function boot() {
    onRoute();
    window.addEventListener('cv:route', function () { onRoute(); setTimeout(onRoute, 200); setTimeout(onRoute, 500); });
    window.addEventListener('hashchange', onRoute);
  }
  if (typeof document !== 'undefined') {
    if (document.body) boot();
    else document.addEventListener('DOMContentLoaded', boot, { once: true });
  }

  window.__cvT4 = {
    normOrigin: normOrigin,
    parsePairingJson: parsePairingJson,
    getBridges: getBridges,
    upsertBridge: upsertBridge,
    removeBridge: removeBridge,
    tokenForUrl: tokenForUrl,
    health: health,
    fetchConfig: fetchConfig,
    importBridgeToSites: importBridgeToSites,
    cats: cats,
    list: list,
    search: search,
    detail: detail,
    resolvePlay: resolvePlay,
    ping: ping
  };
})();
