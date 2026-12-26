/* 幕境 LUMIÈRE · 黑屏自愈 / 视图复位
 * 针对 iOS PWA（添加到主屏幕的网页 App）：
 * 1) 从播放页返回（或播放页被卸载）后，视频原生图层可能残留在最上层导致整屏黑：
 *    等 React 卸载完播放器后，清理残留的 player-lock 锁并强制重建一次渲染树。
 * 2) 从后台切回前台时，WKWebView 合成层可能被系统回收而出现黑屏：
 *    非播放页强制复位重绘；播放页让播放器重新测量视口，正在播放的影片自动续播。
 */
(function () {
  if (window.__cvResilience) return;
  window.__cvResilience = true;

  var lastHash = location.hash || '#/';
  var busy = false;
  var resumeTimer = 0;
  var lastResumeAt = 0;
  var resetToken = 0;

  function pathOf(h) {
    var s = String(h || '');
    s = s.replace(/^#/, '');
    if (s.charAt(0) !== '/') s = '/' + s;
    return s || '/';
  }
  function isPlay(h) { return /^\/play\//.test(pathOf(h)); }
  function hasPlayer() { return !!document.querySelector('.player'); }

  function unlockClasses() {
    try {
      if (!hasPlayer()) {
        document.documentElement.classList.remove('player-lock');
        document.body.classList.remove('player-lock');
      }
    } catch (_) {}
  }
  function clearVt() {
    try {
      var de = document.documentElement;
      if (de.dataset.vtFallback) delete de.dataset.vtFallback;
      if (de.dataset.vtActive) delete de.dataset.vtActive;
    } catch (_) {}
  }
  function nudge() {
    // 强制重建渲染树：让 WKWebView 丢掉已经发黑/失效的合成层
    if (busy || hasPlayer()) return;
    var root = document.getElementById('root');
    if (!root) return;
    busy = true;
    var y = 0;
    try { y = window.scrollY || window.pageYOffset || 0; } catch (_) {}
    try {
      root.style.display = 'none';
      void root.offsetHeight;
      root.style.display = '';
    } catch (_) {}
    clearVt();
    requestAnimationFrame(function () {
      try { if (y > 0) window.scrollTo(0, y); } catch (_) {}
      try { window.dispatchEvent(new Event('resize')); } catch (_) {}
      busy = false;
    });
  }
  function resetAfterPlayer() {
    var token = ++resetToken;
    var tries = 0;
    var step = function () {
      if (token !== resetToken) return;
      unlockClasses();
      if (hasPlayer() && tries < 25) {
        tries += 1;
        setTimeout(step, 60);
        return;
      }
      unlockClasses();
      clearVt();
      nudge();
      setTimeout(function () {
        if (token !== resetToken) return;
        unlockClasses();
        nudge();
      }, 280);
    };
    step();
  }

  // 路由变化：从播放页返回其他页面时强制复位（兼容 hashchange 与 SPA pushState cv:route）
  function onRouteCheck() {
    var prev = lastHash;
    lastHash = location.hash || '#/';
    if (isPlay(prev) && !isPlay(lastHash)) resetAfterPlayer();
  }
  window.addEventListener('hashchange', onRouteCheck);
  window.addEventListener('cv:route', onRouteCheck);

  function onResume() {
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(function () {
      if (document.visibilityState === 'hidden') return;
      if (isPlay(location.hash)) {
        try {
          if (hasPlayer()) {
            document.documentElement.classList.add('player-lock');
            document.body.classList.add('player-lock');
          }
        } catch (_) {}
        try { window.dispatchEvent(new Event('resize')); } catch (_) {}
        try {
          var v = document.querySelector('.player[data-playing="true"] video') || document.querySelector('video');
          if (v && v.paused && document.querySelector('.player[data-playing="true"]')) {
            var p = v.play();
            if (p && p.catch) p.catch(function () {});
          }
        } catch (_) {}
        try { window.dispatchEvent(new CustomEvent('cv:resume')); } catch (_) {}
      } else {
        unlockClasses();
        if (!hasPlayer()) nudge();
      }
    }, 120);
  }
  function scheduleResume(force) {
    var now = Date.now();
    if (!force && now - lastResumeAt < 1200) return;
    lastResumeAt = now;
    onResume();
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') scheduleResume(true);
  });
  window.addEventListener('pageshow', function (e) {
    if (e && e.persisted) scheduleResume(true);
  });
  window.addEventListener('focus', function () {
    if (document.visibilityState !== 'hidden') scheduleResume(false);
  });
})();