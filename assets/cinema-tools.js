/* 幕境 LUMIÈRE · 影院效率工具箱（VisionMPV 启发全套增强）
 * 1) 实时媒体信息 HUD（快捷键 I / 播放页按钮）：分辨率、内核、直连/代理、缓冲、丢帧、HDR、音效状态
 * 2) AB 循环（[ / ]）与场景书签（B 键，持久化 cv.bookmarks.v1，支持跨端同步）
 * 3) 「今晚看什么」随机挑片 + 隐藏不想看的影片（cv.hiddenVods.v1，支持跨端同步与设置页恢复）
 * 4) 专业影院外播菜单（Infuse / VisionMPV / 推送电脑版 VisionMPV / VLC / nPlayer / MX / Kodi + 导出 .m3u/.strm）
 * 5) iOS Siri / 快捷指令深链路由（#/?action=continue|lucky|search&q=...）
 */
(function () {
  'use strict';
  if (window.__cvCinemaTools) return;

  var LS_HIDDEN = 'cv.hiddenVods.v1';
  var LS_MARKS = 'cv.bookmarks.v1';
  var LS_OS_KEY = 'cv.osApiKey';
  var LS_VMPV = 'cv.visionmpv.host.v1';

  function safeParse(raw, dft) {
    try { var v = JSON.parse(raw); return v == null ? dft : v; } catch (_) { return dft; }
  }

  /* ---------------- 隐藏片单（支持跨端同步） ---------------- */
  function getHidden() {
    var arr = safeParse(localStorage.getItem(LS_HIDDEN), []);
    return Array.isArray(arr) ? arr.filter(function (x) { return x && (typeof x === 'string' || x.key); }) : [];
  }
  function saveHidden(arr) {
    try { localStorage.setItem(LS_HIDDEN, JSON.stringify(arr.slice(0, 500))); } catch (_) {}
    try { window.dispatchEvent(new CustomEvent('cv:hidden-updated', { detail: { items: arr } })); } catch (_) {}
  }
  function hideVod(item) {
    if (!item || !item.key) return;
    var list = getHidden().filter(function (x) { return (typeof x === 'string' ? x : x.key) !== item.key; });
    list.unshift({ key: item.key, name: String(item.name || item.key).slice(0, 80), updatedAt: Date.now() });
    saveHidden(list);
  }
  function unhideVod(key) {
    saveHidden(getHidden().filter(function (x) { return (typeof x === 'string' ? x : x.key) !== key; }));
  }

  /* ---------------- 影片书签（支持跨端同步） ---------------- */
  function getBookmarks() {
    var arr = safeParse(localStorage.getItem(LS_MARKS), []);
    return Array.isArray(arr) ? arr.filter(function (x) { return x && x.key && isFinite(x.time); }) : [];
  }
  function saveBookmarks(arr) {
    try { localStorage.setItem(LS_MARKS, JSON.stringify(arr.slice(0, 300))); } catch (_) {}
    try { window.dispatchEvent(new CustomEvent('cv:bookmarks-updated', { detail: { items: arr } })); } catch (_) {}
  }
  function addBookmark(info) {
    if (!info || !info.vodKey || !isFinite(info.time)) return null;
    var sec = Math.max(0, Math.round(info.time));
    var rec = {
      key: info.vodKey + '@' + sec,
      vodKey: info.vodKey,
      title: String(info.title || '影片').slice(0, 60),
      epName: String(info.epName || '').slice(0, 30),
      time: sec,
      label: String(info.label || fmtSec(sec)).slice(0, 40),
      updatedAt: Date.now()
    };
    var list = getBookmarks().filter(function (x) { return x.key !== rec.key; });
    list.unshift(rec);
    saveBookmarks(list);
    return rec;
  }
  function removeBookmark(key) {
    saveBookmarks(getBookmarks().filter(function (x) { return x.key !== key; }));
  }

  function fmtSec(sec) {
    var t = Math.max(0, Math.floor(Number(sec) || 0));
    var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return h > 0 ? (h + ':' + p(m) + ':' + p(s)) : (p(m) + ':' + p(s));
  }

  /* ---------------- 样式（Apple TV+ 静奢黑曜纯白） ---------------- */
  function injectStyle() {
    if (document.getElementById('cvct-style')) return;
    var st = document.createElement('style');
    st.id = 'cvct-style';
    st.textContent = [
      '.cvct-modal-mask{position:fixed;inset:0;z-index:2147483200;background:rgba(0,0,0,.68);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);display:flex;align-items:flex-end;justify-content:center;padding:16px}',
      '@media(min-width:640px){.cvct-modal-mask{align-items:center}}',
      '.cvct-card{width:min(440px,100%);max-height:82dvh;overflow-y:auto;box-sizing:border-box;background:#0c1018;border:1px solid rgba(255,255,255,.15);border-radius:20px;padding:18px;color:#f3f6fb;box-shadow:0 24px 70px rgba(0,0,0,.72);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif}',
      '.cvct-hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px}',
      '.cvct-hd b{font-size:15.5px;font-weight:700;letter-spacing:.01em}',
      '.cvct-x{width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#d7deeb;cursor:pointer;font-size:14px}',
      '.cvct-list{display:flex;flex-direction:column;gap:8px}',
      '.cvct-btn{width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#eef2f9;font-size:13.5px;font-weight:550;cursor:pointer;text-align:left}',
      '.cvct-btn:active{background:rgba(255,255,255,.14)}',
      '.cvct-btn.primary{background:#ffffff;border-color:#ffffff;color:#07090f;font-weight:700}',
      '.cvct-btn small{font-size:11.5px;color:#8e9ab0;font-weight:400}',
      '.cvct-btn.primary small{color:#3a4354}',
      '.cvct-hud{position:fixed;z-index:12055;top:calc(env(safe-area-inset-top,0px) + 56px);left:calc(env(safe-area-inset-left,0px) + 12px);width:min(272px,calc(100vw - 110px));background:rgba(7,9,15,.88);border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:11px 12px;color:#e8edf7;font:11.5px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);box-shadow:0 12px 36px rgba(0,0,0,.55)}',
      '.cvct-hud-hd{display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;font-weight:650;font-size:12px;color:#fff}',
      '.cvct-hud-row{display:flex;justify-content:space-between;gap:8px;border-top:1px solid rgba(255,255,255,.06);padding:3px 0}',
      '.cvct-hud-row span:first-child{color:#8f9bb0}',
      '.cvct-pill{display:inline-flex;align-items:center;gap:5px;height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);color:#eef2f9;font-size:12px;font-weight:550;cursor:pointer}',
      '.cvct-pill:active{background:rgba(255,255,255,.16)}',
      '.cvct-lucky-poster{width:96px;height:142px;border-radius:12px;object-fit:cover;background:rgba(255,255,255,.06);flex:none}',
      '.cvct-row{display:flex;gap:12px;align-items:flex-start;margin-bottom:14px}',
      '.cvct-ab-badge{position:fixed;z-index:12054;bottom:calc(env(safe-area-inset-bottom,0px) + 92px);left:50%;transform:translateX(-50%);padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.94);color:#07090f;font-size:11.5px;font-weight:700;cursor:pointer}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  function openModal(title, renderBody) {
    var old = document.getElementById('cvct-modal');
    if (old) old.remove();
    var mask = document.createElement('div');
    mask.id = 'cvct-modal';
    mask.className = 'cvct-modal-mask';
    var card = document.createElement('div');
    card.className = 'cvct-card';
    var hd = document.createElement('div');
    hd.className = 'cvct-hd';
    var b = document.createElement('b');
    b.textContent = title;
    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'cvct-x';
    x.textContent = '✕';
    x.addEventListener('click', function () { mask.remove(); });
    hd.appendChild(b);
    hd.appendChild(x);
    card.appendChild(hd);
    var body = document.createElement('div');
    card.appendChild(body);
    mask.appendChild(card);
    mask.addEventListener('click', function (e) { if (e.target === mask) mask.remove(); });
    card.addEventListener('click', function (e) { e.stopPropagation(); });
    renderBody(body, function () { mask.remove(); });
    document.body.appendChild(mask);
  }

  function downloadTextFile(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    var u = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = u;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(u); }, 400);
  }

  /* ---------------- 1. 专业影院外播菜单（Tier 3 最佳互补） ---------------- */
  function buildExternalLinks(url, title) {
    var enc = encodeURIComponent(url);
    var ua = (typeof navigator !== 'undefined' && navigator.userAgent) || '';
    var isIOS = /iP(hone|od|ad)/.test(ua) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var isAnd = /Android/i.test(ua);
    return [
      { id: 'infuse', name: 'Infuse（iOS / Apple TV 杜比视界原盘）', sub: '推荐 Apple 生态', href: 'infuse://x-callback-url/play?url=' + enc, primary: isIOS },
      { id: 'visionmpv', name: 'VisionMPV（本地协议 / 局域网电脑推播）', sub: '支持双层 FEL / RTX HDR', href: 'visionmpv://open?url=' + enc, primary: !isIOS && !isAnd },
      { id: 'vlc', name: 'VLC 播放器', sub: '全平台通用解码', href: isIOS ? ('vlc-x-callback://x-callback-url/stream?url=' + enc) : isAnd ? ('intent:' + url + '#Intent;package=org.videolan.vlc;type=video/*;end') : ('vlc://' + url), primary: false },
      { id: 'nplayer', name: isAnd ? 'MX Player / 系统视频选择器' : 'nPlayer', sub: isAnd ? 'Android 原生外播' : 'iOS 硬解', href: isAnd ? ('intent:' + url + '#Intent;type=video/*;end') : ('nplayer-' + url), primary: isAnd }
    ];
  }

  function openExternalMenu(opts) {
    var url = String((opts && opts.url) || '').trim();
    var title = String((opts && opts.title) || '幕境影片').trim();
    if (!url) return;
    openModal('专业影院外播 · ' + title.slice(0, 20), function (body, close) {
      var list = document.createElement('div');
      list.className = 'cvct-list';
      var vmpvCfg = safeParse(localStorage.getItem(LS_VMPV), null);
      if (vmpvCfg && vmpvCfg.origin && vmpvCfg.token) {
        var pushBtn = document.createElement('button');
        pushBtn.type = 'button';
        pushBtn.className = 'cvct-btn primary';
        var pushLeft = document.createElement('span');
        pushLeft.textContent = '推送到电脑版 VisionMPV 播放';
        var pushSub = document.createElement('small');
        pushSub.style.display = 'block';
        pushSub.textContent = vmpvCfg.origin;
        pushLeft.appendChild(pushSub);
        var pushArr = document.createElement('span');
        pushArr.textContent = '→';
        pushBtn.appendChild(pushLeft);
        pushBtn.appendChild(pushArr);
        pushBtn.addEventListener('click', function () {
          pushBtn.disabled = true;
          fetch(vmpvCfg.origin.replace(/\/+$/, '') + '/api/v1/ai/watch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Vision-Token': vmpvCfg.token },
            body: JSON.stringify({ requestId: 'cv-' + Date.now(), title: title, url: url, mode: 'auto' })
          }).then(function () { close(); }).catch(function () { pushBtn.disabled = false; });
        });
        list.appendChild(pushBtn);
      }
      buildExternalLinks(url, title).forEach(function (lk) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cvct-btn' + (lk.primary ? ' primary' : '');
        var left = document.createElement('span');
        left.textContent = lk.name;
        var sm = document.createElement('small');
        sm.style.display = 'block';
        sm.textContent = lk.sub;
        left.appendChild(sm);
        var arr = document.createElement('span');
        arr.textContent = '↗';
        btn.appendChild(left);
        btn.appendChild(arr);
        btn.addEventListener('click', function () {
          try { if (navigator.clipboard) navigator.clipboard.writeText(url).catch(function () {}); } catch (_) {}
          location.href = lk.href;
          close();
        });
        list.appendChild(btn);
      });
      // 导出 .m3u / .strm 与复制链接
      var expRow = document.createElement('div');
      expRow.style.cssText = 'display:flex;gap:8px;margin-top:4px';
      [
        { label: '导出 .m3u', fn: function () { downloadTextFile(title.replace(/[\\/:*?"<>|]/g, '_') + '.m3u', '#EXTM3U\n#EXTINF:-1,' + title + '\n' + url + '\n', 'audio/x-mpegurl'); } },
        { label: '导出 .strm', fn: function () { downloadTextFile(title.replace(/[\\/:*?"<>|]/g, '_') + '.strm', url + '\n', 'text/plain'); } },
        { label: '复制直链', fn: function () { try { navigator.clipboard.writeText(url); } catch (_) {} close(); } }
      ].forEach(function (act) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cvct-btn';
        b.style.justifyContent = 'center';
        b.style.padding = '10px 8px';
        b.style.fontSize = '12px';
        b.textContent = act.label;
        b.addEventListener('click', act.fn);
        expRow.appendChild(b);
      });
      list.appendChild(expRow);
      body.appendChild(list);
    });
  }

  /* ---------------- 2. 实时媒体信息 HUD（Stats HUD） ---------------- */
  var hudEl = null;
  var hudTimer = null;

  function renderHud() {
    if (!hudEl) return;
    var v = document.querySelector('.player video');
    var api = window.__cvPlayerApi;
    var st = (api && typeof api.getStats === 'function') ? api.getStats() : {};
    var rows = [];
    if (v) {
      var w = v.videoWidth || 0, h = v.videoHeight || 0;
      rows.push(['分辨率', w && h ? (w + '×' + h + ' (' + (w / Math.max(1, h)).toFixed(2) + ':1)') : '探测中']);
      var src = v.currentSrc || v.src || '';
      var engine = st.engine || (src.indexOf('blob:') === 0 ? 'hls.js (MSE/MMS)' : /\.m3u8/i.test(src) ? 'Apple AVFoundation' : 'HTML5 Direct');
      rows.push(['播放内核', engine]);
      rows.push(['传输通路', st.proxied || src.indexOf('/api/proxy') >= 0 ? '同源边缘代理' : '片源直连']);
      if (st.bitrate > 50000) rows.push(['估算码率', (st.bitrate / 1e6).toFixed(2) + ' Mbps']);
      if (st.qualityLabel) rows.push(['画质标签', st.qualityLabel]);
      var bufAhead = 0;
      try {
        for (var i = 0; i < v.buffered.length; i++) {
          if (v.buffered.start(i) <= v.currentTime + 0.5 && v.buffered.end(i) >= v.currentTime) {
            bufAhead = Math.max(0, v.buffered.end(i) - v.currentTime);
            break;
          }
        }
      } catch (_) {}
      rows.push(['缓冲余量', bufAhead.toFixed(1) + ' s · ' + fmtSec(v.currentTime) + '/' + fmtSec(v.duration)]);
      try {
        var q = typeof v.getVideoPlaybackQuality === 'function' ? v.getVideoPlaybackQuality() : null;
        if (q) rows.push(['丢帧统计', q.droppedVideoFrames + ' / ' + q.totalVideoFrames]);
      } catch (_) {}
      var dsp = window.__cvAudioDsp ? window.__cvAudioDsp.getState() : null;
      if (dsp && dsp.active) {
        rows.push(['音频 DSP', [dsp.surround ? '虚拟环绕' : '', dsp.nightDrc ? '夜间防炸音' : '', dsp.delayMs ? ('+' + dsp.delayMs + 'ms') : ''].filter(Boolean).join(' · ')]);
      }
    } else {
      rows.push(['状态', '当前不在播放页']);
    }
    var body = hudEl.querySelector('.cvct-hud-body');
    if (!body) return;
    body.textContent = '';
    rows.forEach(function (r) {
      var d = document.createElement('div');
      d.className = 'cvct-hud-row';
      var k = document.createElement('span'); k.textContent = r[0];
      var val = document.createElement('span'); val.textContent = r[1];
      d.appendChild(k); d.appendChild(val);
      body.appendChild(d);
    });
  }

  function toggleStatsHud(force) {
    var want = typeof force === 'boolean' ? force : !hudEl;
    if (!want) {
      if (hudTimer) { clearInterval(hudTimer); hudTimer = null; }
      if (hudEl) { hudEl.remove(); hudEl = null; }
      return false;
    }
    if (!hudEl) {
      hudEl = document.createElement('div');
      hudEl.className = 'cvct-hud';
      var hd = document.createElement('div');
      hd.className = 'cvct-hud-hd';
      var t = document.createElement('span');
      t.textContent = '媒体信息面板 (Stats)';
      var x = document.createElement('button');
      x.type = 'button';
      x.style.cssText = 'border:0;background:transparent;color:#9aa5b8;cursor:pointer;font-size:13px';
      x.textContent = '✕';
      x.addEventListener('click', function () { toggleStatsHud(false); });
      hd.appendChild(t); hd.appendChild(x);
      var body = document.createElement('div');
      body.className = 'cvct-hud-body';
      hudEl.appendChild(hd);
      hudEl.appendChild(body);
      document.body.appendChild(hudEl);
    }
    renderHud();
    if (!hudTimer) hudTimer = setInterval(renderHud, 1000);
    return true;
  }

  /* ---------------- 3. AB 循环与场景书签 ---------------- */
  var loopA = null, loopB = null, abBadge = null;

  function clearAbLoop() {
    loopA = null; loopB = null;
    if (abBadge) { abBadge.remove(); abBadge = null; }
  }
  function updateAbBadge() {
    if (loopA == null && loopB == null) { clearAbBadge(); return; }
    if (!abBadge) {
      abBadge = document.createElement('button');
      abBadge.type = 'button';
      abBadge.className = 'cvct-ab-badge';
      abBadge.addEventListener('click', clearAbLoop);
      document.body.appendChild(abBadge);
    }
    abBadge.textContent = 'AB 循环：' + (loopA != null ? fmtSec(loopA) : '--') + ' → ' + (loopB != null ? fmtSec(loopB) : '待设 B') + '（点此取消）';
  }
  function setLoopPoint(which) {
    var v = document.querySelector('.player video');
    if (!v) return;
    if (which === 'A') { loopA = v.currentTime || 0; if (loopB != null && loopB <= loopA + 1) loopB = null; }
    else { loopB = v.currentTime || 0; if (loopA == null || loopB <= loopA + 1) { loopA = Math.max(0, loopB - 10); } }
    updateAbBadge();
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('timeupdate', function (e) {
      if (loopA != null && loopB != null && e.target && e.target.tagName === 'VIDEO') {
        if (e.target.currentTime >= loopB) e.target.currentTime = loopA;
      }
    }, true);
  }

  function openCinemaPanel() {
    var v = document.querySelector('.player video');
    var api = window.__cvPlayerApi;
    var st = (api && typeof api.getStats === 'function') ? api.getStats() : {};
    var dsp = window.__cvAudioDsp ? window.__cvAudioDsp.getState() : { delayMs: 0, surround: false, nightDrc: false };
    openModal('影院工具 · 音效 / 信息 / 书签 / 外播', function (body, close) {
      var list = document.createElement('div');
      list.className = 'cvct-list';

      // 媒体信息 & 手机遥控 & 外播
      var row1 = document.createElement('div');
      row1.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px';
      [
        { label: hudEl ? '关闭媒体信息 HUD' : '媒体信息 HUD (I)', fn: function () { toggleStatsHud(); close(); } },
        { label: '专业外播 / 导出', fn: function () { close(); openExternalMenu({ url: st.streamUrl || (v && (v.currentSrc || v.src)) || '', title: st.title || '幕境影片' }); } },
        { label: '手机扫码遥控', fn: function () { close(); if (window.__cvRemote) window.__cvRemote.openReceiverModal(); } },
        { label: '+ 添加当前书签 (B)', fn: function () { if (v) { addBookmark({ vodKey: st.vodKey || location.hash, title: st.title || '影片', epName: st.epName || '', time: v.currentTime }); } close(); } }
      ].forEach(function (act) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cvct-btn';
        b.style.justifyContent = 'center';
        b.style.padding = '10px 8px';
        b.style.fontSize = '12.5px';
        b.textContent = act.label;
        b.addEventListener('click', act.fn);
        row1.appendChild(b);
      });
      list.appendChild(row1);

      // AB 循环
      var abRow = document.createElement('div');
      abRow.style.cssText = 'display:flex;gap:8px';
      [
        { label: '设起点 A' + (loopA != null ? ' (' + fmtSec(loopA) + ')' : ''), fn: function () { setLoopPoint('A'); close(); } },
        { label: '设终点 B' + (loopB != null ? ' (' + fmtSec(loopB) + ')' : ''), fn: function () { setLoopPoint('B'); close(); } },
        { label: '取消 AB', fn: function () { clearAbLoop(); close(); } }
      ].forEach(function (act) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cvct-btn';
        b.style.justifyContent = 'center';
        b.style.padding = '9px 6px';
        b.style.fontSize = '12px';
        b.textContent = act.label;
        b.addEventListener('click', act.fn);
        abRow.appendChild(b);
      });
      list.appendChild(abRow);

      // WebAudio 音效与蓝牙延迟
      var dspBox = document.createElement('div');
      dspBox.style.cssText = 'padding:12px;border-radius:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);display:flex;flex-direction:column;gap:8px';
      dspBox.innerHTML =
        '<div style="font-size:12.5px;font-weight:650">影院音效与蓝牙延迟（WebAudio）</div>' +
        '<div style="display:flex;gap:8px">' +
          '<button type="button" class="cvct-pill" id="cvct-sur">' + (dsp.surround ? '✓ 耳机虚拟环绕' : '耳机虚拟环绕') + '</button>' +
          '<button type="button" class="cvct-pill" id="cvct-drc">' + (dsp.nightDrc ? '✓ 夜间防炸音' : '夜间防炸音') + '</button>' +
        '</div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px">' +
          '<span style="color:#9aa5b8">音频延迟（蓝牙校准）</span>' +
          '<div style="display:flex;align-items:center;gap:6px">' +
            '<button type="button" class="cvct-pill" id="cvct-dminus">-25ms</button>' +
            '<span id="cvct-dval" style="min-width:46px;text-align:center">' + dsp.delayMs + 'ms</span>' +
            '<button type="button" class="cvct-pill" id="cvct-dplus">+25ms</button>' +
          '</div>' +
        '</div>' +
        '<div id="cvct-dsp-note" style="font-size:11px;color:#8e9ab0">提示：未开启时零介入音频管线；iOS 原生全屏由系统 AVPlayer 直接输出。</div>';
      list.appendChild(dspBox);

      var refreshDsp = function (res) {
        var s = res.state;
        var surBtn = dspBox.querySelector('#cvct-sur');
        var drcBtn = dspBox.querySelector('#cvct-drc');
        surBtn.textContent = s.surround ? '✓ 耳机虚拟环绕' : '耳机虚拟环绕';
        surBtn.style.background = s.surround ? '#fff' : '';
        surBtn.style.color = s.surround ? '#07090f' : '';
        drcBtn.textContent = s.nightDrc ? '✓ 夜间防炸音' : '夜间防炸音';
        drcBtn.style.background = s.nightDrc ? '#fff' : '';
        drcBtn.style.color = s.nightDrc ? '#07090f' : '';
        dspBox.querySelector('#cvct-dval').textContent = s.delayMs + 'ms';
        if (res.iosNativeLimited) dspBox.querySelector('#cvct-dsp-note').textContent = '已保存设置；iOS 原生全屏播放由系统直接硬解音频，WebAudio 仅在桌面/安卓网页播放生效。';
      };
      dspBox.querySelector('#cvct-sur').addEventListener('click', function () {
        if (window.__cvAudioDsp) refreshDsp(window.__cvAudioDsp.update({ surround: !window.__cvAudioDsp.getState().surround }, v));
      });
      dspBox.querySelector('#cvct-drc').addEventListener('click', function () {
        if (window.__cvAudioDsp) refreshDsp(window.__cvAudioDsp.update({ nightDrc: !window.__cvAudioDsp.getState().nightDrc }, v));
      });
      dspBox.querySelector('#cvct-dminus').addEventListener('click', function () {
        if (window.__cvAudioDsp) refreshDsp(window.__cvAudioDsp.update({ delayMs: window.__cvAudioDsp.getState().delayMs - 25 }, v));
      });
      dspBox.querySelector('#cvct-dplus').addEventListener('click', function () {
        if (window.__cvAudioDsp) refreshDsp(window.__cvAudioDsp.update({ delayMs: window.__cvAudioDsp.getState().delayMs + 25 }, v));
      });

      // 当前影片书签列表
      var marks = getBookmarks().filter(function (m) { return !st.vodKey || m.vodKey === st.vodKey; }).slice(0, 8);
      if (marks.length) {
        var mTitle = document.createElement('div');
        mTitle.style.cssText = 'font-size:12px;color:#9aa5b8;margin-top:4px';
        mTitle.textContent = '本片书签（点击跳转）';
        list.appendChild(mTitle);
        marks.forEach(function (mk) {
          var row = document.createElement('div');
          row.style.cssText = 'display:flex;gap:6px';
          var jb = document.createElement('button');
          jb.type = 'button';
          jb.className = 'cvct-btn';
          jb.style.padding = '8px 10px';
          jb.style.fontSize = '12px';
          jb.textContent = fmtSec(mk.time) + ' · ' + (mk.epName || mk.label);
          jb.addEventListener('click', function () { if (v) v.currentTime = mk.time; close(); });
          var db = document.createElement('button');
          db.type = 'button';
          db.className = 'cvct-pill';
          db.style.color = '#ffb4b4';
          db.textContent = '删';
          db.addEventListener('click', function () { removeBookmark(mk.key); row.remove(); });
          row.appendChild(jb);
          row.appendChild(db);
          list.appendChild(row);
        });
      }

      body.appendChild(list);
    });
  }

  /* ---------------- 4. 「今晚看什么」随机挑片 ---------------- */
  function openLuckyModal() {
    var hiddenSet = {};
    getHidden().forEach(function (x) { hiddenSet[typeof x === 'string' ? x : x.key] = true; });
    var pool = (Array.isArray(window.__cvHomePool) && window.__cvHomePool.length) ? window.__cvHomePool : [];
    if (!pool.length) {
      var cached = safeParse(localStorage.getItem('cv.homeFeed.v3'), null);
      if (cached && Array.isArray(cached.list)) pool = cached.list;
    }
    pool = pool.filter(function (it) { return it && it.siteId && it.vodId && !hiddenSet[it.siteId + ':' + it.vodId]; });
    if (!pool.length) {
      openModal('今晚看什么', function (body) { body.textContent = '片库仍在加载中，请稍候两秒再试一次。'; });
      return;
    }
    var pickOne = function (excludeKey) {
      var cand = pool.filter(function (x) { return (x.siteId + ':' + x.vodId) !== excludeKey; });
      var src = cand.length ? cand : pool;
      return src[Math.floor(Math.random() * src.length)];
    };
    var current = pickOne('');
    openModal('今晚看什么 · 随机挑片', function (body, close) {
      var render = function () {
        body.textContent = '';
        var row = document.createElement('div');
        row.className = 'cvct-row';
        if (current.pic) {
          var img = document.createElement('img');
          img.className = 'cvct-lucky-poster';
          img.src = current.pic;
          img.alt = current.name;
          row.appendChild(img);
        }
        var info = document.createElement('div');
        info.style.cssText = 'flex:1;min-width:0';
        var h = document.createElement('div');
        h.style.cssText = 'font-size:16px;font-weight:700;color:#fff;margin-bottom:6px';
        h.textContent = current.name;
        var meta = document.createElement('div');
        meta.style.cssText = 'font-size:12px;color:#9aa5b8;margin-bottom:6px';
        meta.textContent = [current.year, current.typeName, current.remarks, current.siteName].filter(Boolean).join(' · ');
        var desc = document.createElement('div');
        desc.style.cssText = 'font-size:12px;color:#c3ccdb;line-height:1.5';
        desc.textContent = (current.content || '高清 1080P / 4K 严选片源，直接开播。').slice(0, 90);
        info.appendChild(h); info.appendChild(meta); info.appendChild(desc);
        row.appendChild(info);
        body.appendChild(row);

        var acts = document.createElement('div');
        acts.className = 'cvct-list';
        var go = document.createElement('button');
        go.type = 'button';
        go.className = 'cvct-btn primary';
        go.innerHTML = '<span>立即进入详情观看</span><span>▶</span>';
        go.addEventListener('click', function () {
          close();
          location.hash = '#/detail/' + encodeURIComponent(current.siteId) + '/' + encodeURIComponent(current.vodId);
        });
        var subRow = document.createElement('div');
        subRow.style.cssText = 'display:flex;gap:8px';
        var nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'cvct-btn';
        nextBtn.style.justifyContent = 'center';
        nextBtn.textContent = '换一部';
        nextBtn.addEventListener('click', function () {
          current = pickOne(current.siteId + ':' + current.vodId);
          render();
        });
        var hideBtn = document.createElement('button');
        hideBtn.type = 'button';
        hideBtn.className = 'cvct-btn';
        hideBtn.style.justifyContent = 'center';
        hideBtn.style.color = '#ffb4b4';
        hideBtn.textContent = '不感兴趣，隐藏';
        hideBtn.addEventListener('click', function () {
          hideVod({ key: current.siteId + ':' + current.vodId, name: current.name });
          pool = pool.filter(function (x) { return (x.siteId + ':' + x.vodId) !== (current.siteId + ':' + current.vodId); });
          if (!pool.length) { close(); return; }
          current = pickOne('');
          render();
        });
        subRow.appendChild(nextBtn);
        subRow.appendChild(hideBtn);
        acts.appendChild(go);
        acts.appendChild(subRow);
        body.appendChild(acts);
      };
      render();
    });
  }

  /* ---------------- 5. 路由按需注入（首页随机 / 详情隐藏 / 播放页工具 / 设置页高级配置） ---------------- */
  function injectHomeLucky() {
    var h = location.hash || '#/';
    if (h !== '#/' && h !== '#' && h.indexOf('#/?') !== 0) return;
    if (document.getElementById('cvct-lucky-btn')) return;
    var bar = document.querySelector('.home-head, .hero-actions, .page-head');
    if (!bar) return;
    var btn = document.createElement('button');
    btn.id = 'cvct-lucky-btn';
    btn.type = 'button';
    btn.className = 'cvct-pill';
    btn.textContent = '🎲 今晚看什么';
    btn.addEventListener('click', openLuckyModal);
    bar.appendChild(btn);
  }

  function injectDetailHide() {
    var m = (location.hash || '').match(/^#\/detail\/([^/?]+)\/([^/?]+)/);
    if (!m) return;
    if (document.getElementById('cvct-hide-btn')) return;
    var bar = document.querySelector('.detail-actions, .detail-hero__actions, .page-head');
    if (!bar) return;
    var key = decodeURIComponent(m[1]) + ':' + decodeURIComponent(m[2]);
    var btn = document.createElement('button');
    btn.id = 'cvct-hide-btn';
    btn.type = 'button';
    btn.className = 'cvct-pill';
    btn.textContent = '隐藏此片';
    btn.addEventListener('click', function () {
      var titleEl = document.querySelector('h1, .detail-title');
      hideVod({ key: key, name: (titleEl && titleEl.textContent) || key });
      btn.textContent = '已隐藏（可在设置恢复）';
      btn.disabled = true;
    });
    bar.appendChild(btn);
  }

  function injectPlayerToolsBtn() {
    if (!/^#\/play\//.test(location.hash || '')) {
      if (hudEl) toggleStatsHud(false);
      clearAbLoop();
      return;
    }
    var player = document.querySelector('.player');
    if (!player || document.getElementById('cvct-player-btn')) return;
    var btn = document.createElement('button');
    btn.id = 'cvct-player-btn';
    btn.type = 'button';
    btn.className = 'cvct-pill';
    btn.textContent = '影院工具';
    btn.addEventListener('click', function (e) { e.stopPropagation(); openCinemaPanel(); });
    var iosSlot = player.querySelector('#cv-ios-tools-slot');
    if (iosSlot) {
      iosSlot.appendChild(btn);
    } else {
      btn.style.cssText = 'position:absolute;z-index:8;top:calc(env(safe-area-inset-top,0px) + 66px);right:calc(env(safe-area-inset-right,0px) + 12px);height:30px;padding:0 11px;font-size:12px;background:rgba(12,17,28,.66);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)';
      ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click'].forEach(function (ev) {
        btn.addEventListener(ev, function (e) { e.stopPropagation(); }, false);
      });
      player.appendChild(btn);
    }
  }

  function injectSettingsExtras() {
    if ((location.hash || '').indexOf('#/settings') !== 0) return;
    if (document.getElementById('cvct-settings-group')) return;
    var anchor = document.getElementById('cvs-group') || document.querySelector('.settings-group');
    if (!anchor || !anchor.parentElement) return;
    var curSettings = safeParse(localStorage.getItem('cv.settings'), {});
    var curOsKey = '';
    try { curOsKey = localStorage.getItem(LS_OS_KEY) || ''; } catch (_) {}
    var curVmpv = safeParse(localStorage.getItem(LS_VMPV), { origin: '', token: '' });
    var hidden = getHidden();
    var baseOrigin = location.origin || 'https://yingxia.cc.cd';

    var wrap = document.createElement('div');
    wrap.className = 'settings-group';
    wrap.id = 'cvct-settings-group';
    wrap.innerHTML =
      '<div class="g-title"><span>影库增强 · 遥控 · Siri 与外播联动</span><span class="faint" style="font-weight:500">v2.7</span></div>' +
      '<div class="glass-panel settings-card">' +
        '<div class="set-row">' +
          '<div class="lbl"><b>手机扫码遥控（大屏 / 电脑被控）</b><span>生成二维码，用手机扫一扫远程控制播放、搜片与推播</span></div>' +
          '<button type="button" class="btn btn-primary btn-sm" id="cvct-open-remote">打开二维码</button>' +
        '</div>' +
        '<div class="set-row" style="flex-direction:column;align-items:stretch;gap:8px">' +
          '<div class="lbl"><b>TMDB 海报刮削 Key & OpenSubtitles 字幕 Key（可选）</b><span>填入 TMDB API Key 可在 NAS 页自动补全 WebDAV 电影海报；填入 OpenSubtitles Key 提升在线搜字幕命中率</span></div>' +
          '<input class="input" id="cvct-tmdb" placeholder="TMDB API Key（v3，可选）" value="' + String(curSettings.tmdbKey || '').replace(/"/g, '&quot;') + '" autocomplete="off" />' +
          '<input class="input" id="cvct-os" placeholder="OpenSubtitles API Key（可选）" value="' + String(curOsKey).replace(/"/g, '&quot;') + '" autocomplete="off" />' +
          '<div class="lbl" style="margin-top:4px"><b>局域网电脑版 VisionMPV 推播（可选）</b><span>在电脑版 VisionMPV 开启手机遥控后填入局域网地址与协管令牌，播放页可一键推送原盘给电脑播放</span></div>' +
          '<div style="display:flex;gap:8px">' +
            '<input class="input" id="cvct-vmpv-url" placeholder="http://192.168.1.20:17889" value="' + String(curVmpv.origin || '').replace(/"/g, '&quot;') + '" style="flex:1;min-width:0" />' +
            '<input class="input" id="cvct-vmpv-tok" type="password" placeholder="Token" value="' + String(curVmpv.token || '').replace(/"/g, '&quot;') + '" style="width:120px" />' +
          '</div>' +
          '<div style="display:flex;justify-content:flex-end;gap:8px;align-items:center"><span id="cvct-save-msg" class="faint" style="font-size:12px"></span><button type="button" class="btn btn-ghost btn-sm" id="cvct-save-keys">保存配置</button></div>' +
        '</div>' +
        '<div class="set-row" style="flex-direction:column;align-items:stretch;gap:6px">' +
          '<div class="lbl"><b>iOS Siri 快捷指令深链</b><span>在 iPhone「快捷指令」新建「打开 URL」，粘贴下方链接即可对 Siri 喊话直达</span></div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:6px">' +
            '<button type="button" class="cvct-pill" data-copy="' + baseOrigin + '/#/?action=continue">复制「继续观看」链接</button>' +
            '<button type="button" class="cvct-pill" data-copy="' + baseOrigin + '/#/?action=lucky">复制「今晚看什么」链接</button>' +
            '<button type="button" class="cvct-pill" data-copy="' + baseOrigin + '/#/?action=search&q=">复制「快捷搜片」链接</button>' +
          '</div>' +
        '</div>' +
        '<div class="set-row">' +
          '<div class="lbl"><b>已隐藏的影片（' + hidden.length + ' 部）</b><span>首页不再展示已隐藏影片，随时可一键恢复</span></div>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="cvct-manage-hidden">管理 / 恢复</button>' +
        '</div>' +
      '</div>';

    anchor.parentElement.insertBefore(wrap, anchor.nextSibling);
    wrap.querySelector('#cvct-open-remote').addEventListener('click', function () {
      if (window.__cvRemote) window.__cvRemote.openReceiverModal();
    });
    wrap.querySelector('#cvct-save-keys').addEventListener('click', function () {
      var s0 = safeParse(localStorage.getItem('cv.settings'), {});
      s0.tmdbKey = (wrap.querySelector('#cvct-tmdb').value || '').trim();
      try { localStorage.setItem('cv.settings', JSON.stringify(s0)); } catch (_) {}
      try { localStorage.setItem(LS_OS_KEY, (wrap.querySelector('#cvct-os').value || '').trim()); } catch (_) {}
      var vo = (wrap.querySelector('#cvct-vmpv-url').value || '').trim();
      var vt = (wrap.querySelector('#cvct-vmpv-tok').value || '').trim();
      try { localStorage.setItem(LS_VMPV, JSON.stringify({ origin: vo, token: vt })); } catch (_) {}
      var msg = wrap.querySelector('#cvct-save-msg');
      msg.style.color = '#8ee6b0';
      msg.textContent = '已保存';
    });
    wrap.querySelectorAll('[data-copy]').forEach(function (b) {
      b.addEventListener('click', function () {
        var u = b.getAttribute('data-copy');
        try { navigator.clipboard.writeText(u); } catch (_) {}
        var old = b.textContent;
        b.textContent = '✓ 已复制';
        setTimeout(function () { b.textContent = old; }, 1600);
      });
    });
    wrap.querySelector('#cvct-manage-hidden').addEventListener('click', function () {
      openModal('已隐藏的影片', function (body, close) {
        var arr = getHidden();
        if (!arr.length) { body.textContent = '当前没有隐藏任何影片。'; return; }
        var list = document.createElement('div');
        list.className = 'cvct-list';
        arr.forEach(function (it) {
          var k = typeof it === 'string' ? it : it.key;
          var nm = typeof it === 'string' ? it : (it.name || it.key);
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'cvct-btn';
          b.innerHTML = '<span></span><small>点击恢复</small>';
          b.firstChild.textContent = nm;
          b.addEventListener('click', function () { unhideVod(k); b.remove(); });
          list.appendChild(b);
        });
        body.appendChild(list);
      });
    });
  }

  /* ---------------- 6. Siri / 深链动作执行 ---------------- */
  var lastDeepAction = '';
  function handleDeepAction() {
    var h = location.hash || '';
    var qIdx = h.indexOf('?');
    if (qIdx < 0) return;
    var sp = new URLSearchParams(h.slice(qIdx + 1));
    var act = sp.get('action');
    if (!act) return;
    var sig = act + '|' + (sp.get('q') || '');
    if (sig === lastDeepAction) return;
    lastDeepAction = sig;
    if (act === 'continue') {
      var hist = safeParse(localStorage.getItem('cv.history'), []);
      var first = Array.isArray(hist) && hist[0];
      if (first && first.siteId && first.vodId) {
        location.hash = '#/play/' + encodeURIComponent(first.siteId) + '/' + encodeURIComponent(first.vodId) + '/' + (first.lineIdx || 0) + '/' + (first.epIdx || 0);
      }
    } else if (act === 'lucky') {
      setTimeout(openLuckyModal, 350);
    } else if (act === 'search') {
      var q = sp.get('q') || '';
      location.hash = '#/search' + (q ? ('?q=' + encodeURIComponent(q)) : '');
    }
  }

  // 键盘快捷键（I 信息面板、[ / ] AB 循环、B 书签）
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (!/^#\/play\//.test(location.hash || '')) return;
      if (e.key === 'i' || e.key === 'I') toggleStatsHud();
      else if (e.key === '[') setLoopPoint('A');
      else if (e.key === ']') setLoopPoint('B');
      else if (e.key === '\\') clearAbLoop();
      else if (e.key === 'b' || e.key === 'B') {
        var v = document.querySelector('.player video');
        var st = (window.__cvPlayerApi && window.__cvPlayerApi.getStats) ? window.__cvPlayerApi.getStats() : {};
        if (v) addBookmark({ vodKey: st.vodKey || location.hash, title: st.title || '影片', epName: st.epName || '', time: v.currentTime });
      }
    });
  }

  function tickRoute() {
    handleDeepAction();
    injectHomeLucky();
    injectDetailHide();
    injectPlayerToolsBtn();
    injectSettingsExtras();
  }

  function boot() {
    injectStyle();
    tickRoute();
    window.addEventListener('cv:route', function () { tickRoute(); setTimeout(tickRoute, 200); setTimeout(tickRoute, 600); });
    window.addEventListener('hashchange', function () { tickRoute(); setTimeout(tickRoute, 200); });
    setTimeout(tickRoute, 600);
  }
  if (typeof document !== 'undefined') {
    if (document.body) boot();
    else document.addEventListener('DOMContentLoaded', boot, { once: true });
  }

  window.__cvCinemaTools = {
    getHidden: getHidden,
    hideVod: hideVod,
    unhideVod: unhideVod,
    getBookmarks: getBookmarks,
    addBookmark: addBookmark,
    removeBookmark: removeBookmark,
    openExternalMenu: openExternalMenu,
    buildExternalLinks: buildExternalLinks,
    openCinemaPanel: openCinemaPanel,
    openLuckyModal: openLuckyModal,
    toggleStatsHud: toggleStatsHud,
    setLoopPoint: setLoopPoint,
    clearAbLoop: clearAbLoop
  };
})();
