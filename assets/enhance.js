/* 幕境 LUMIÈRE · 平台增强（iOS PWA / 通用体验）
 * 1) iOS 标记（html[data-ios]）用于毛玻璃降级等 CSS
 * 2) iOS audioSession=playback（静音键下也能出声）
 * 3) Service Worker 新版本提示 + 手动触发更新
 * 4) iOS Safari「添加到主屏幕」引导（仅非独立模式）
 * 5) Screen Wake Lock 封装（供一起看语音等非视频场景使用）
 * 6) navigator.storage.persist()、图片异步解码 */
(function () {
  'use strict';
  if (window.__cvEnhanceInit) return;
  window.__cvEnhanceInit = true;

  var UA = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var standalone = false;
  try {
    standalone = !!navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  } catch (_) {}
  var html = document.documentElement;
  try {
    if (isIOS) html.dataset.ios = '1';
    html.dataset.standalone = standalone ? '1' : '0';
  } catch (_) {}

  /* ---------- audioSession：iPhone 静音键下也能出声 ---------- */
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch (_) {}

  /* ---------- 持久存储 ---------- */
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  } catch (_) {}

  /* ---------- 图片异步解码（不阻塞主线程/滚动） ---------- */
  function markImg(img) {
    try {
      if (!img || img.tagName !== 'IMG') return;
      if (!img.decoding) img.decoding = 'async';
      if (img.getAttribute('data-cvprio') === '1') return; // 已按首屏可见性标记过，避免重复布局计算
      var vw = window.innerWidth || 390, vh = window.innerHeight || 844;
      var r = img.getBoundingClientRect();
      var nearV = r.top < vh * 1.35 && r.bottom > -240;
      var nearH = r.left < vw * 1.3 && r.right > -240;
      if (nearV && nearH) {
        img.fetchPriority = 'high';
        if (img.loading === 'lazy') img.loading = 'eager';
      } else {
        img.fetchPriority = 'low';
        try { img.loading = 'lazy'; } catch (_) {}
      }
      img.setAttribute('data-cvprio', '1');
    } catch (_) {}
  }
  function sweep(root) {
    try {
      if (!root || root.nodeType !== 1) return;
      if (root.tagName === 'IMG') markImg(root);
      var list = root.querySelectorAll ? root.querySelectorAll('img:not([decoding])') : null;
      if (list) for (var i = 0; i < list.length; i++) markImg(list[i]);
      var more = root.querySelectorAll ? root.querySelectorAll('img:not([data-cvprio])') : null;
      // 兜底：刚插入的图片立即按首屏可见性分级
      if (more) for (var k = 0; k < more.length; k++) markImg(more[k]);
    } catch (_) {}
  }
  sweep(document);
  try {
    var imgMo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        var added = muts[i].addedNodes;
        for (var j = 0; j < added.length; j++) sweep(added[j]);
      }
    });
    imgMo.observe(document.documentElement, { childList: true, subtree: true });
  } catch (_) {}

  /* ---------- 小工具：底部提示条 ---------- */
  function toastBar(id, htmlText, actions, opts) {
    opts = opts || {};
    var old = document.getElementById(id);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var bar = document.createElement('div');
    bar.id = id;
    bar.style.cssText = 'position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 86px);transform:translateX(-50%);z-index:2147483000;max-width:min(430px,calc(100vw - 24px));box-sizing:border-box;background:rgba(10,14,22,.94);border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:10px 12px;color:#eef2f9;font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;box-shadow:0 14px 44px rgba(0,0,0,.55);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);display:flex;align-items:center;gap:10px;';
    var txt = document.createElement('div');
    txt.style.cssText = 'flex:1;min-width:0;';
    txt.innerHTML = htmlText;
    bar.appendChild(txt);
    (actions || []).forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = a.label;
      b.style.cssText = a.primary
        ? 'flex:none;height:32px;padding:0 14px;border-radius:999px;border:0;background:linear-gradient(180deg,#4f8cff,#2f66e0);color:#fff;font-size:12.5px;font-weight:600;cursor:pointer;'
        : 'flex:none;height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#cfd6e4;font-size:12.5px;cursor:pointer;';
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        try { a.onClick && a.onClick(); } catch (_) {}
        if (a.close !== false && bar.parentNode) bar.parentNode.removeChild(bar);
      });
      bar.appendChild(b);
    });
    document.body.appendChild(bar);
    if (opts.autoClose) setTimeout(function () { if (bar.parentNode) bar.parentNode.removeChild(bar); }, opts.autoClose);
    return bar;
  }

  /* ---------- Service Worker：新版本提示 + 手动更新 ---------- */
  function initSwUpdate() {
    if (!('serviceWorker' in navigator)) return;
    var sw = navigator.serviceWorker;
    var hadController = !!sw.controller;
    var reloading = false;
    sw.addEventListener('controllerchange', function () {
      if (!reloading || !hadController) return;
      reloading = false;
      window.location.reload();
    });
    function promptUpdate(reg) {
      if (!reg || !reg.waiting) return;
      if (document.getElementById('cv-upd-bar')) return;
      toastBar(
        'cv-upd-bar',
        '<b style="font-weight:650">发现新版本</b><span style="color:#93a0b5"> · 已下载完成，刷新即可用</span>',
        [
          { label: '稍后', close: true },
          {
            label: '立即更新',
            primary: true,
            close: true,
            onClick: function () {
              reloading = true;
              try { reg.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (_) {}
              // 万一 SW 已自动接管（无 controllerchange），6 秒后兜底刷新
              setTimeout(function () { if (reloading) { reloading = false; window.location.reload(); } }, 6000);
            }
          }
        ]
      );
    }
    sw.ready.then(function (reg) {
      if (reg.waiting && sw.controller) promptUpdate(reg);
      reg.addEventListener('updatefound', function () {
        var nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', function () {
          if (nw.state === 'installed' && sw.controller) promptUpdate(reg);
        });
      });
      // iOS 独立模式可能长时间不检查更新：回到前台且距上次检查 >30 分钟时主动 update()
      var lastCheck = Date.now();
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) return;
        var now = Date.now();
        if (now - lastCheck < 30 * 60 * 1000) return;
        lastCheck = now;
        try { reg.update().catch(function () {}); } catch (_) {}
      });
    }).catch(function () {});
  }

  /* ---------- iOS 添加到主屏幕引导（仅 Safari 标签页，非独立模式） ---------- */
  function initA2hsGuide() {
    if (!isIOS || standalone) return;
    var KEY = 'cv.a2hs.v1';
    try {
      var rec = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (rec && rec.forever) return;
      if (rec && rec.until && Date.now() < rec.until) return;
    } catch (_) {}
    function maybeShow() {
      var h = location.hash || '';
      if (h.indexOf('#/play') === 0 || h.indexOf('#/live') === 0) return;
      if (document.getElementById('cv-a2hs-bar')) return;
      toastBar(
        'cv-a2hs-bar',
        '<b style="font-weight:650">📲 添加到主屏幕</b><div style="margin-top:2px;color:#c3ccdb;font-size:12px;line-height:1.5">点 Safari 底部「分享」按钮 <span style="display:inline-block;padding:0 4px;border:1px solid rgba(255,255,255,.35);border-radius:5px">↑</span> → 「添加到主屏幕」，以后从桌面图标打开：独立全屏、不丢登录与进度、更省电更流畅。</div>',
        [
          {
            label: '不再提示',
            close: true,
            onClick: function () {
              try { localStorage.setItem(KEY, JSON.stringify({ forever: true })); } catch (_) {}
            }
          },
          {
            label: '知道了',
            primary: true,
            close: true,
            onClick: function () {
              try { localStorage.setItem(KEY, JSON.stringify({ until: Date.now() + 3 * 24 * 3600 * 1000 })); } catch (_) {}
            }
          }
        ]
      );
    }
    setTimeout(maybeShow, 1600);
  }

  /* ---------- Screen Wake Lock 封装（一起看语音等场景） ---------- */
  var wakeSentinel = null;
  var wakeWanted = false;
  function acquireWake() {
    try {
      if (!('wakeLock' in navigator) || !navigator.wakeLock) return Promise.resolve(false);
      if (wakeSentinel && !wakeSentinel.released) return Promise.resolve(true);
      return navigator.wakeLock.request('screen').then(function (s) {
        wakeSentinel = s;
        try { s.addEventListener('release', function () { if (wakeSentinel === s) wakeSentinel = null; }); } catch (_) {}
        return true;
      }).catch(function () { return false; });
    } catch (_) { return Promise.resolve(false); }
  }
  function releaseWake() {
    wakeWanted = false;
    try { if (wakeSentinel) wakeSentinel.release(); } catch (_) {}
    wakeSentinel = null;
  }
  window.__cvWake = {
    acquire: function () { wakeWanted = true; return acquireWake(); },
    release: releaseWake
  };
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && wakeWanted) acquireWake();
  });

  /* ---------- 启动 ---------- */
  function boot() {
    initSwUpdate();
    initA2hsGuide();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();