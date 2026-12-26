/* 幕境 LUMIÈRE · iOS 原生 HLS 清晰度切换
 * 背景：iPhone/iPad 走系统原生 HLS（<video src=m3u8>），hls.js 的 ABR/清晰度菜单不可用，
 * 主程序此前只把 m3u8 的最高码率子流交给原生播放器。本脚本在 fetch 层旁路嗅探
 * master playlist（#EXT-X-STREAM-INF），在播放器内注入「清晰度」胶囊按钮，
 * 点选不同变体时切换 video.src 并保留播放进度；偏好按分辨率标签记住（cv.iosQuality.v1）。 */
(function () {
  'use strict';
  if (window.__cvIosHlsInit) return;
  window.__cvIosHlsInit = true;

  var UA = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || document.documentElement.dataset.ios === '1';
  if (!isIOS) return;

  var LS_PREF = 'cv.iosQuality.v1';
  var state = {
    master: null,        // { masterUrl, variants:[{url,label,w,h,bw}] }
    prefLabel: '',
    appliedMasters: {},
    root: null,
    els: {},
    panelOpen: false
  };
  try {
    var saved = JSON.parse(localStorage.getItem(LS_PREF) || 'null');
    if (saved && typeof saved.label === 'string') state.prefLabel = saved.label;
  } catch (_) {}

  function savePref(label) {
    state.prefLabel = label || '';
    try {
      if (state.prefLabel) localStorage.setItem(LS_PREF, JSON.stringify({ label: state.prefLabel }));
      else localStorage.removeItem(LS_PREF);
    } catch (_) {}
  }

  /* ---------------- URL 工具 ---------------- */
  function realUrlOf(u) {
    try {
      var abs = new URL(u, location.href);
      if (abs.pathname.indexOf('/api/proxy') >= 0) {
        var q = abs.searchParams.get('url');
        if (q) return q;
      }
      return abs.href;
    } catch (_) { return u; }
  }

  function looksLikeM3u8(u) {
    if (!u) return false;
    var low = String(u).toLowerCase();
    return low.indexOf('.m3u8') >= 0 || low.indexOf('m3u8') >= 0;
  }

  /* ---------------- master playlist 解析 ---------------- */
  function labelOf(w, h, bw) {
    var res = '';
    var full1080 = (w >= 1900 && h >= 1060) || (h >= 1900 && w >= 1060);
    var is4k = (w >= 3800 && h >= 2100) || (h >= 3800 && w >= 2100);
    var is2k = (w >= 2500 || h >= 1400);
    if (is4k) res = '4K';
    else if (is2k) res = '2K';
    else if (full1080) res = '1080P';
    else if (h >= 700 || w >= 1200) res = '720P';
    else if (h > 0) res = h + 'P';
    else res = '高清';
    var rate = bw >= 1e6 ? (bw / 1e6).toFixed(1) + 'M' : '';
    return rate ? (res + ' · ' + rate) : res;
  }

  function parseMaster(txt, reqUrl) {
    try {
      if (!txt || !/#EXT-X-STREAM-INF/i.test(txt)) return null;
      var masterUrl = realUrlOf(reqUrl);
      var lines = txt.replace(/\r/g, '').split('\n');
      var variants = [];
      var seen = {};
      for (var k = 0; k < lines.length; k++) {
        if (!/^#EXT-X-STREAM-INF:/i.test(lines[k].trim())) continue;
        var inf = lines[k];
        var next = '';
        for (var m = k + 1; m < lines.length; m++) {
          var ln = lines[m].trim();
          if (!ln) continue;
          if (ln.charAt(0) === '#') {
            if (/^#EXT-X-STREAM-INF:/i.test(ln)) break;
            continue;
          }
          next = ln;
          break;
        }
        if (!next) continue;
        var rm = /RESOLUTION\s*=\s*(\d{3,4})\s*[x×]\s*(\d{3,4})/i.exec(inf);
        var bm = /(?:AVERAGE-)?BANDWIDTH\s*=\s*(\d+)/i.exec(inf);
        var w = rm ? Number(rm[1]) : 0, h = rm ? Number(rm[2]) : 0, bw = bm ? Number(bm[1]) : 0;
        var abs;
        try { abs = new URL(next, masterUrl).href; } catch (_) { abs = next; }
        if (seen[abs]) continue;
        seen[abs] = 1;
        var label = labelOf(w, h, bw);
        var score = (w >= 3800 || h >= 2100 ? 4e12 : (w >= 1900 && h >= 1060) || (h >= 1900 && w >= 1060) ? 2e12 : 0) + w * h * 1e3 + Math.max(w, h) * 1e5 + bw;
        variants.push({ url: abs, label: label, w: w, h: h, bw: bw, score: score });
      }
      if (variants.length < 1) return null;
      variants.sort(function (a, b) { return b.score - a.score; });
      // 同 label 去重（保留码率更高的一条）
      var uniq = [], labels = {};
      variants.forEach(function (v) {
        var key = v.label.split(' · ')[0];
        if (labels[key]) return;
        labels[key] = 1;
        uniq.push(v);
      });
      return { masterUrl: masterUrl, variants: uniq, at: Date.now() };
    } catch (_) { return null; }
  }

  /* ---------------- fetch 旁路嗅探 ---------------- */
  function installFetchHook() {
    if (window.__cvFetchHooked) return;
    window.__cvFetchHooked = true;
    var origFetch = window.fetch;
    if (typeof origFetch !== 'function') return;
    window.fetch = function (input, init) {
      var p = origFetch.apply(this, arguments);
      try {
        var u = typeof input === 'string' ? input : (input && input.url) || '';
        if (looksLikeM3u8(u)) {
          p.then(function (res) {
            try {
              if (!res || !res.ok) return;
              var ct = res.headers && res.headers.get && (res.headers.get('content-type') || '');
              if (ct && /json|html|javascript|css|image/i.test(ct)) return;
              res.clone().text().then(function (txt) {
                if (txt && txt.indexOf('#EXT-X-STREAM-INF') >= 0) {
                  var parsed = parseMaster(txt, u);
                  if (parsed) setMaster(parsed);
                }
              }).catch(function () {});
            } catch (_) {}
          }, function () {});
        }
      } catch (_) {}
      return p;
    };
    // XHR 也顺手嗅一下（个别源/旧内核走 XHR）
    try {
      var origOpen = XMLHttpRequest.prototype.open;
      var origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method, url) {
        try { this.__cvUrl = url; } catch (_) {}
        return origOpen.apply(this, arguments);
      };
      XMLHttpRequest.prototype.send = function () {
        try {
          var xhr = this;
          if (looksLikeM3u8(xhr.__cvUrl || '')) {
            xhr.addEventListener('load', function () {
              try {
                var txt = xhr.responseText || '';
                if (txt && txt.indexOf('#EXT-X-STREAM-INF') >= 0) {
                  var parsed = parseMaster(txt, xhr.__cvUrl);
                  if (parsed) setMaster(parsed);
                }
              } catch (_) {}
            });
          }
        } catch (_) {}
        return origSend.apply(this, arguments);
      };
    } catch (_) {}
  }

  function setMaster(m) {
    if (!m) return;
    // 同一个 master 的重复抓取忽略，避免重置
    if (state.master && state.master.masterUrl === m.masterUrl && state.master.variants.length === m.variants.length) return;
    state.master = m;
    ensure();
    updateUi();
    // 新 master 出现时，尝试把用户偏好的清晰度应用到当前视频
    tryAutoApply();
    try { window.dispatchEvent(new CustomEvent('cv-quality-master', { detail: m })); } catch (_) {}
  }

  function videoEl() {
    var r = root() || document.querySelector('.player');
    return r ? r.querySelector('video') : null;
  }
  function root() {
    if (state.root && document.contains(state.root)) return state.root;
    return document.querySelector('.player');
  }
  function videoSrc(v) {
    if (!v) return '';
    return v.currentSrc || v.src || '';
  }
  function matchVariant(v, variants) {
    var src = videoSrc(v);
    if (!src) return -1;
    var realSrc = realUrlOf(src);
    for (var i = 0; i < variants.length; i++) {
      var vu = variants[i].url;
      if (src === vu || realSrc === vu || src.indexOf(vu) >= 0 || vu === realSrc) return i;
      // 忽略协议/查询串差异
      try {
        var a = new URL(src), b = new URL(vu);
        if (a.host === b.host && a.pathname === b.pathname) return i;
      } catch (_) {}
    }
    return -1;
  }
  function isNativeHls(v) {
    var src = videoSrc(v);
    if (!src || src.indexOf('blob:') === 0) return false;
    return looksLikeM3u8(src);
  }

  /* ---------------- UI ---------------- */
  function injectStyle() {
    if (document.getElementById('cvq-style')) return;
    var st = document.createElement('style');
    st.id = 'cvq-style';
    st.textContent = [
      '.cvq-btn{position:absolute;z-index:8;top:calc(env(safe-area-inset-top,0px) + 104px);right:calc(env(safe-area-inset-right,0px) + 12px);display:inline-flex;align-items:center;gap:4px;height:30px;padding:0 11px;border-radius:999px;background:rgba(12,17,28,.66);border:1px solid rgba(255,255,255,.18);color:#e8edf7;font-size:12px;line-height:1;letter-spacing:.02em;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}',
      '.cvq-btn:active{transform:scale(.96)}',
      '.cvq-btn[hidden]{display:none}',
      '.cvq-panel{position:absolute;z-index:22;top:calc(env(safe-area-inset-top,0px) + 144px);right:calc(env(safe-area-inset-right,0px) + 12px);width:min(240px,calc(100vw - 24px));box-sizing:border-box;background:rgba(9,13,21,.95);border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:8px;color:#e8edf7;font-size:12.5px;line-height:1.4;box-shadow:0 14px 44px rgba(0,0,0,.55);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);touch-action:manipulation}',
      '.cvq-panel[hidden]{display:none}',
      '.cvq-hd{padding:4px 6px 6px;font-size:11.5px;color:#93a0b5;display:flex;justify-content:space-between;align-items:center}',
      '.cvq-hd b{font-size:12.5px;color:#e8edf7;font-weight:650}',
      '.cvq-item{display:flex;align-items:center;justify-content:space-between;width:100%;box-sizing:border-box;padding:9px 10px;border-radius:10px;border:0;background:transparent;color:#e8edf7;font-size:12.5px;text-align:left;cursor:pointer}',
      '.cvq-item:active{background:rgba(255,255,255,.08)}',
      '.cvq-item.on{background:rgba(255,255,255,.14);color:#ffffff;font-weight:600}',
      '.cvq-item .cvq-tick{font-size:12px;color:#ffffff}',
      '.cvq-toast{position:absolute;z-index:24;left:50%;top:14%;transform:translateX(-50%);max-width:82%;padding:8px 14px;border-radius:999px;background:rgba(12,16,24,.88);border:1px solid rgba(255,255,255,.16);color:#f2f5fb;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;opacity:0;transition:opacity .2s}',
      '.cvq-toast.show{opacity:1}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  function toast(msg) {
    if (!state.els.toast) return;
    state.els.toast.textContent = msg;
    state.els.toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { state.els.toast.classList.remove('show'); }, 2000);
  }

  function buildUi(player) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cvq-btn';
    btn.hidden = true;
    btn.setAttribute('aria-label', '清晰度');
    btn.innerHTML = '<span>清晰度</span>';

    var panel = document.createElement('div');
    panel.className = 'cvq-panel';
    panel.hidden = true;

    var toastEl = document.createElement('div');
    toastEl.className = 'cvq-toast';

    [btn, panel].forEach(function (el) {
      ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click'].forEach(function (ev) {
        el.addEventListener(ev, function (e) { e.stopPropagation(); }, false);
      });
    });
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      state.panelOpen = !state.panelOpen;
      panel.hidden = !state.panelOpen;
      if (state.panelOpen) renderPanel();
    });
    panel.addEventListener('click', function (e) {
      var item = e.target && e.target.closest ? e.target.closest('.cvq-item') : null;
      if (!item) return;
      var idx = Number(item.getAttribute('data-idx'));
      var m = state.master;
      if (!m || !m.variants[idx]) return;
      applyVariant(m.variants[idx], true);
      state.panelOpen = false;
      panel.hidden = true;
      updateUi();
    });

    state.root = player;
    state.els = { btn: btn, panel: panel, toast: toastEl };
    var slot = player.querySelector('#cv-ios-tools-slot');
    if (slot) slot.appendChild(btn);
    else player.appendChild(btn);
    player.appendChild(panel);
    player.appendChild(toastEl);
  }

  function renderPanel() {
    var m = state.master;
    var panel = state.els.panel;
    if (!m || !panel) return;
    var v = videoEl();
    var curIdx = matchVariant(v, m.variants);
    var html = '<div class="cvq-hd"><b>清晰度</b><span>iOS 原生 HLS</span></div>';
    for (var i = 0; i < m.variants.length; i++) {
      var it = m.variants[i];
      var on = i === curIdx;
      html += '<button type="button" class="cvq-item' + (on ? ' on' : '') + '" data-idx="' + i + '">' +
        '<span>' + it.label + '</span>' +
        '<span class="cvq-tick">' + (on ? '✓ 当前' : '') + '</span></button>';
    }
    panel.innerHTML = html;
  }

  function updateUi() {
    if (!state.els.btn) return;
    var v = videoEl();
    var m = state.master;
    var show = !!(m && m.variants && m.variants.length > 1 && v && isNativeHls(v));
    state.els.btn.hidden = !show;
    if (show) {
      var curIdx = matchVariant(v, m.variants);
      var shortLbl = curIdx >= 0 ? m.variants[curIdx].label.split(' · ')[0] : (state.prefLabel || '最高');
      var sp = state.els.btn.querySelector('span');
      if (sp) sp.textContent = shortLbl; else state.els.btn.textContent = shortLbl;
    }
    if (!show && state.els.panel) {
      state.els.panel.hidden = true;
      state.panelOpen = false;
    }
  }

  /* ---------------- 切换清晰度 ---------------- */
  function applyVariant(variant, byUser) {
    var v = videoEl();
    if (!v || !variant) return;
    if (byUser) {
      savePref(variant.label.split(' · ')[0]);
      toast('已切换清晰度：' + variant.label + '（保进度）');
    }
    var curSrc = videoSrc(v);
    if (curSrc === variant.url) return;
    var pos = 0, playing = false;
    try { pos = v.currentTime || 0; playing = !v.paused; } catch (_) {}
    var applied = false;
    function onMeta() {
      if (applied) return;
      applied = true;
      v.removeEventListener('loadedmetadata', onMeta);
      try { if (pos > 1) v.currentTime = pos; } catch (_) {}
      if (playing) { try { var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (_) {} }
    }
    v.addEventListener('loadedmetadata', onMeta);
    try {
      v.src = variant.url;
      if (typeof v.load === 'function') v.load();
    } catch (_) {}
    // 兜底：8 秒没触发 loadedmetadata 就移除监听，避免残留
    setTimeout(function () { try { v.removeEventListener('loadedmetadata', onMeta); } catch (_) {} }, 8000);
  }

  function isMasterSrc(v, m) {
    try {
      var a = new URL(realUrlOf(videoSrc(v)));
      var b = new URL(m.masterUrl);
      return a.host === b.host && a.pathname === b.pathname;
    } catch (_) { return false; }
  }

  function tryAutoApply() {
    try {
      var m = state.master;
      if (!m || !m.variants || !m.variants.length) return;
      if (state.appliedMasters[m.masterUrl]) return;
      var v = videoEl();
      if (!v || !isNativeHls(v)) return;
      var curIdx = matchVariant(v, m.variants);
      var onMaster = isMasterSrc(v, m);
      if (curIdx < 0 && !onMaster) return;
      state.appliedMasters[m.masterUrl] = 1;
      var target = null;
      if (state.prefLabel) {
        for (var i = 0; i < m.variants.length; i++) {
          if (m.variants[i].label.split(' · ')[0] === state.prefLabel) { target = m.variants[i]; break; }
        }
      }
      if (!target) {
        if (!onMaster) return;
        // 没有手动偏好时默认锁定最高清晰度子流，避免 iOS 原生 ABR 在弱网/波动时自动降画质
        target = m.variants[0];
      }
      if (curIdx >= 0 && target === m.variants[curIdx]) return;
      applyVariant(target, false);
    } catch (_) {}
  }

  /* ---------------- 挂载与路由变化 ---------------- */
  function ensure() {
    var player = document.querySelector('.player');
    if (!player) {
      state.root = null;
      state.els = {};
      return;
    }
    if (state.root !== player || !document.documentElement.contains(state.els.btn)) {
      try {
        var olds = document.querySelectorAll('.cvq-btn,.cvq-panel,.cvq-toast');
        for (var i = 0; i < olds.length; i++) {
          if (olds[i].parentNode !== player) olds[i].parentNode.removeChild(olds[i]);
        }
      } catch (_) {}
      buildUi(player);
      // 换集/换源时刷新
      try {
        var v = player.querySelector('video');
        if (v) {
          v.addEventListener('loadedmetadata', function () { updateUi(); tryAutoApply(); });
          v.addEventListener('emptied', function () { setTimeout(updateUi, 100); });
        }
      } catch (_) {}
    }
  }

  injectStyle();
  installFetchHook();

  function isPlayRoute() {
    return /^#\/play\//.test(location.hash || '');
  }

  var moActive = false;
  var mo = new MutationObserver(function () {
    if (mo._t) return;
    mo._t = setTimeout(function () {
      mo._t = 0;
      ensure();
      updateUi();
      if (state.root && videoEl() && moActive) {
        try { mo.disconnect(); moActive = false; } catch (_) {}
      }
    }, 100);
  });
  function syncRoute() {
    if (isPlayRoute()) {
      ensure();
      updateUi();
      if ((!state.root || !videoEl()) && !moActive && document.body) {
        try { mo.observe(document.body, { childList: true, subtree: true }); moActive = true; } catch (_) {}
      }
    } else {
      if (moActive) { try { mo.disconnect(); moActive = false; } catch (_) {} }
      state.root = null;
      state.els = {};
      state.panelOpen = false;
    }
  }
  function installRouteHook() {
    if (window.__cvRouteHooked) return;
    window.__cvRouteHooked = true;
    var fire = function () { try { window.dispatchEvent(new Event('cv:route')); } catch (_) {} };
    ['pushState', 'replaceState'].forEach(function (fn) {
      try {
        var orig = history[fn];
        if (typeof orig === 'function') {
          history[fn] = function () { var r = orig.apply(this, arguments); fire(); return r; };
        }
      } catch (_) {}
    });
    window.addEventListener('hashchange', fire);
    window.addEventListener('popstate', fire);
  }
  function boot() {
    installRouteHook();
    syncRoute();
    window.addEventListener('cv:route', function () {
      syncRoute();
      setTimeout(syncRoute, 120);
      setTimeout(syncRoute, 400);
    });
    // 视频 src 改变时刷新按钮可见性
    document.addEventListener('loadstart', function (e) {
      if (e.target && e.target.tagName === 'VIDEO') setTimeout(function () { ensure(); updateUi(); tryAutoApply(); }, 60);
    }, true);
    document.addEventListener('loadedmetadata', function (e) {
      if (e.target && e.target.tagName === 'VIDEO') { ensure(); updateUi(); tryAutoApply(); if (state.panelOpen) renderPanel(); }
    }, true);
  }
  if (document.body) boot();
  else document.addEventListener('DOMContentLoaded', boot, { once: true });

  // 调试/测试钩子
  window.__cvQuality = {
    master: function () { return state.master; },
    parse: parseMaster,
    apply: function (idx) { if (state.master && state.master.variants[idx]) applyVariant(state.master.variants[idx], true); },
    ui: function () { return { btnHidden: state.els.btn ? state.els.btn.hidden : null, panelHidden: state.els.panel ? state.els.panel.hidden : null }; }
  };
})();