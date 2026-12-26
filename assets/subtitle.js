/* 幕境 LUMIÈRE · 外挂字幕（SRT / VTT / ASS / SSA）
 * 独立脚本：在播放器内注入「字幕」胶囊按钮与设置面板，纯前端解析并叠加渲染，不改动播放器核心。
 * 支持 UTF-8 / GBK 编码、时间偏移、字号调节；设置记在 localStorage(cv.subtitle.v1)。 */
(function () {
  'use strict';
  if (window.__cvSubtitleInit) return;
  window.__cvSubtitleInit = true;

  var LS_KEY = 'cv.subtitle.v1';
  var S = { size: 20, offset: 0 };
  try {
    var saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      if (typeof saved.size === 'number' && saved.size >= 12 && saved.size <= 44) S.size = saved.size;
      if (typeof saved.offset === 'number' && isFinite(saved.offset)) S.offset = saved.offset;
    }
  } catch (_) {}

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (_) {}
  }

  /* ---------------- 样式 ---------------- */
  function injectStyle() {
    if (document.getElementById('cvsub-style')) return;
    var st = document.createElement('style');
    st.id = 'cvsub-style';
    st.textContent = [
      '.cvsub-btn{position:absolute;z-index:8;top:calc(env(safe-area-inset-top,0px) + 104px);right:calc(env(safe-area-inset-right,0px) + 12px);display:inline-flex;align-items:center;gap:4px;height:30px;padding:0 11px;border-radius:999px;background:rgba(12,17,28,.66);border:1px solid rgba(255,255,255,.18);color:#e8edf7;font-size:12px;line-height:1;letter-spacing:.02em;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}',
      '.cvsub-btn:active{transform:scale(.96)}',
      '.player:has(.cvq-btn:not([hidden])) .cvsub-btn{top:calc(env(safe-area-inset-top,0px) + 142px)}',
      '.player:has(.cvq-btn:not([hidden])) .cvsub-panel{top:calc(env(safe-area-inset-top,0px) + 182px)}',
      '.cvsub-btn.is-on{background:#ffffff;border-color:#ffffff;color:#07090f;font-weight:650}',
      '.cvsub-btn .cvsub-dot{width:6px;height:6px;border-radius:50%;background:#7d8aa3}',
      '.cvsub-btn.is-on .cvsub-dot{background:#07090f}',
      '.cvsub-layer{position:absolute;left:0;right:0;bottom:11%;z-index:3;pointer-events:none;text-align:center;padding:0 6%;display:flex;justify-content:center;opacity:0;transition:opacity .12s}',
      '.cvsub-layer.show{opacity:1}',
      '.cvsub-line{display:inline-block;max-width:100%;white-space:pre-wrap;word-break:break-word;font-weight:600;line-height:1.32;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.95),0 0 8px rgba(0,0,0,.75);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif}',
      '.cvsub-panel{position:absolute;z-index:22;top:calc(env(safe-area-inset-top,0px) + 144px);right:calc(env(safe-area-inset-right,0px) + 12px);width:min(292px,calc(100vw - 24px));box-sizing:border-box;background:rgba(9,13,21,.95);border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:12px 12px 10px;color:#e8edf7;font-size:12.5px;line-height:1.4;box-shadow:0 14px 44px rgba(0,0,0,.55);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);touch-action:manipulation}',
      '.cvsub-panel[hidden]{display:none}',
      '.cvsub-panel .cvsub-hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}',
      '.cvsub-panel .cvsub-hd b{font-size:13px;font-weight:650;letter-spacing:.02em}',
      '.cvsub-panel .cvsub-x{width:26px;height:26px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#cfd6e4;font-size:14px;line-height:1;cursor:pointer}',
      '.cvsub-panel .cvsub-name{font-size:11.5px;color:#93a0b5;margin:0 0 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.cvsub-panel .cvsub-name.on{color:#f4f7fc}',
      '.cvsub-panel .cvsub-pick{display:flex;align-items:center;justify-content:center;height:36px;border-radius:10px;background:#ffffff;color:#07090f;font-size:12.5px;font-weight:650;cursor:pointer;margin-bottom:9px;text-align:center}',
      '.cvsub-panel .cvsub-pick:active{filter:brightness(.92)}',
      '.cvsub-panel .cvsub-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid rgba(255,255,255,.07)}',
      '.cvsub-panel .cvsub-row:first-of-type{border-top:0}',
      '.cvsub-panel .cvsub-row .lb{color:#c3ccdb;font-size:12px;white-space:nowrap}',
      '.cvsub-panel .cvsub-step{display:inline-flex;align-items:center;gap:6px}',
      '.cvsub-panel .cvsub-step button{min-width:30px;height:28px;padding:0 8px;border-radius:8px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);color:#e8edf7;font-size:14px;line-height:1;cursor:pointer}',
      '.cvsub-panel .cvsub-step button:active{background:rgba(255,255,255,.16)}',
      '.cvsub-panel .cvsub-val{min-width:52px;text-align:center;font-variant-numeric:tabular-nums;color:#fff;font-size:12px}',
      '.cvsub-panel .cvsub-clear{width:100%;height:30px;margin-top:6px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:transparent;color:#ffb4b4;font-size:12px;cursor:pointer}',
      '.cvsub-panel .cvsub-clear[hidden]{display:none}',
      '.cvsub-toast{position:absolute;z-index:24;left:50%;top:14%;transform:translateX(-50%);max-width:82%;padding:8px 14px;border-radius:999px;background:rgba(12,16,24,.88);border:1px solid rgba(255,255,255,.16);color:#f2f5fb;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;opacity:0;transition:opacity .2s}',
      '.cvsub-toast.show{opacity:1}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  /* ---------------- 解析 ---------------- */
  function secFromParts(h, m, s, frac) {
    var f = 0;
    if (frac) {
      frac = (frac + '000').slice(0, 3);
      f = parseInt(frac, 10) / 1000;
    }
    return (parseInt(h || '0', 10) || 0) * 3600 + (parseInt(m, 10) || 0) * 60 + (parseInt(s, 10) || 0) + f;
  }

  function parseSrtOrVtt(txt) {
    var cues = [];
    var norm = txt.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/^WEBVTT[^\n]*\n(?:[^\n]*\n)*?\n/, '');
    var blocks = norm.split(/\n{2,}/);
    for (var i = 0; i < blocks.length; i++) {
      var lines = blocks[i].split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      if (!lines.length) continue;
      var tl = '';
      for (var k = 0; k < lines.length && k < 3; k++) {
        if (lines[k].indexOf('-->') >= 0) { tl = lines[k]; break; }
      }
      if (!tl) continue;
      var mt = tl.match(/(\d{1,2}:)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?\s*-->\s*(\d{1,2}:)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?/);
      if (!mt) continue;
      var sHours = mt[1] ? parseInt(mt[1], 10) : 0;
      var sMin = parseInt(mt[2], 10), sSec = parseInt(mt[3], 10);
      var eHours = mt[5] ? parseInt(mt[5], 10) : 0;
      var eMin = parseInt(mt[6], 10), eSec = parseInt(mt[7], 10);
      var s = secFromParts(sHours, sMin, sSec, mt[4] || '');
      var e = secFromParts(eHours, eMin, eSec, mt[8] || '');
      if (!(e > s)) continue;
      var tlIdx = lines.indexOf(tl);
      var text = lines.slice(tlIdx + 1).join('\n')
        .replace(/<[^>]+>/g, '')
        .replace(/\{\\[^}]*\}/g, '')
        .trim();
      if (text) cues.push({ s: s, e: e, text: text });
    }
    cues.sort(function (a, b) { return a.s - b.s; });
    return cues;
  }

  function parseAss(txt) {
    var cues = [];
    var lines = txt.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
    var inEvents = false, fields = null;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (/^\[/.test(line)) { inEvents = /^\[events\]/i.test(line); fields = null; continue; }
      if (!inEvents) continue;
      if (/^format\s*:/i.test(line)) {
        fields = line.slice(line.indexOf(':') + 1).split(',').map(function (x) { return x.trim().toLowerCase(); });
        continue;
      }
      if (/^dialogue\s*:/i.test(line)) {
        var body = line.slice(line.indexOf(':') + 1).replace(/^\s+/, '');
        var expected = fields ? fields.length : 10;
        var parts = body.split(',');
        if (parts.length > expected) {
          parts[expected - 1] = parts.slice(expected - 1).join(',');
          parts.length = expected;
        }
        if (parts.length < expected) continue;
        var idx = {};
        (fields || ['layer','start','end','style','name','marginl','marginr','marginv','effect','text']).forEach(function (f, n) { idx[f] = n; });
        var st = (parts[idx.start] || '').trim(), en = (parts[idx.end] || '').trim();
        var tm = st.match(/^(\d+):(\d{2}):(\d{2})[.:](\d{1,3})$/);
        var tm2 = en.match(/^(\d+):(\d{2}):(\d{2})[.:](\d{1,3})$/);
        if (!tm || !tm2) continue;
        var s = secFromParts(tm[1], tm[2], tm[3], tm[4]);
        var e = secFromParts(tm2[1], tm2[2], tm2[3], tm2[4]);
        var text = (parts[idx.text] || '')
          .replace(/\{[^}]*\}/g, '')
          .replace(/\\[Nn]/g, '\n')
          .replace(/\\h/g, ' ')
          .trim();
        if (text && e > s) cues.push({ s: s, e: e, text: text });
      }
    }
    cues.sort(function (a, b) { return a.s - b.s; });
    return cues;
  }

  function parseSubtitle(txt, fileName) {
    var lower = (fileName || '').toLowerCase();
    if (/\.(ass|ssa)$/.test(lower) || (/\[Events\]/i.test(txt) && /Dialogue\s*:/i.test(txt))) return parseAss(txt);
    return parseSrtOrVtt(txt);
  }
  window.__cvParseSubtitle = parseSubtitle;

  function decodeBuffer(ab) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(ab); } catch (_) {}
    try { return new TextDecoder('gb18030').decode(ab); } catch (_) {}
    try { return new TextDecoder('gbk').decode(ab); } catch (_) {}
    try { return new TextDecoder('utf-8').decode(ab); } catch (_) {}
    return '';
  }

  /* ---------------- 运行时状态 ---------------- */
  var cues = [];
  var fileName = '';
  var currentSrc = '';
  var lastCueIdx = -1;
  var renderedIdx = -1;
  var root = null;
  var els = {};
  var tickTimer = null;
  var boundVideo = null;
  var nativeTrackUrl = '';

  function fmtVttTime(sec) {
    var t = Math.max(0, Number(sec) || 0);
    var h = Math.floor(t / 3600);
    var m = Math.floor((t % 3600) / 60);
    var s = Math.floor(t % 60);
    var ms = Math.round((t - Math.floor(t)) * 1000);
    if (ms >= 1000) { s += 1; ms -= 1000; }
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + '.' + String(ms).padStart(3, '0');
  }
  function clearNativeTrack(v) {
    try {
      if (nativeTrackUrl) { URL.revokeObjectURL(nativeTrackUrl); nativeTrackUrl = ''; }
      var vid = v || getVideo();
      if (!vid) return;
      var olds = vid.querySelectorAll('track.cvsub-native-track');
      for (var i = 0; i < olds.length; i++) olds[i].remove();
    } catch (_) {}
  }
  function syncNativeTrack() {
    try {
      var vid = getVideo();
      clearNativeTrack(vid);
      if (!vid || !cues.length) return;
      var lines = ['WEBVTT', ''];
      for (var i = 0; i < cues.length; i++) {
        var s = cues[i].s + S.offset;
        var e = cues[i].e + S.offset;
        if (e <= 0) continue;
        lines.push(fmtVttTime(Math.max(0, s)) + ' --> ' + fmtVttTime(e));
        lines.push(cues[i].text);
        lines.push('');
      }
      var blob = new Blob([lines.join('\n')], { type: 'text/vtt;charset=utf-8' });
      nativeTrackUrl = URL.createObjectURL(blob);
      var tr = document.createElement('track');
      tr.className = 'cvsub-native-track';
      tr.kind = 'subtitles';
      tr.srclang = 'zh';
      tr.label = fileName || '外挂字幕';
      tr.src = nativeTrackUrl;
      tr.default = true;
      vid.appendChild(tr);
      try { if (tr.track) tr.track.mode = 'showing'; } catch (_) {}
    } catch (_) {}
  }

  function stopTicker() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  }
  function syncTicker() {
    if (cues.length > 0 && root && els.layer) {
      if (!tickTimer) tickTimer = setInterval(renderTick, 150);
    } else {
      stopTicker();
    }
  }
  function bindVideoEvents(v) {
    if (boundVideo === v) return;
    if (boundVideo) {
      try {
        boundVideo.removeEventListener('timeupdate', renderTick);
        boundVideo.removeEventListener('seeked', renderTick);
        boundVideo.removeEventListener('emptied', renderTick);
      } catch (_) {}
    }
    boundVideo = v || null;
    if (boundVideo) {
      boundVideo.addEventListener('timeupdate', renderTick);
      boundVideo.addEventListener('seeked', renderTick);
      boundVideo.addEventListener('emptied', renderTick);
    }
  }

  function getVideo() {
    var r = root || document.querySelector('.player');
    if (!r) return null;
    return r.querySelector('video');
  }

  function findCue(t) {
    var n = cues.length;
    if (!n) return -1;
    var i;
    for (i = Math.max(0, lastCueIdx - 1); i < Math.min(n, lastCueIdx + 4); i++) {
      if (t >= cues[i].s && t < cues[i].e) return i;
    }
    var lo = 0, hi = n - 1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (t < cues[mid].s) hi = mid - 1;
      else if (t >= cues[mid].e) lo = mid + 1;
      else return mid;
    }
    return -1;
  }

  function renderTick() {
    if (!els.layer) return;
    var v = getVideo();
    if (!v) { els.layer.classList.remove('show'); return; }
    if (cues.length && currentSrc && v.currentSrc !== currentSrc && v.src !== currentSrc) {
      if (v.currentSrc || v.src) {
        // 切集/换源：旧字幕时间轴不一致，自动卸载
        cues = []; fileName = ''; lastCueIdx = -1; renderedIdx = -1;
        els.layer.classList.remove('show');
        clearNativeTrack(v);
        stopTicker();
        updateUi();
      }
    }
    if (!cues.length) { els.layer.classList.remove('show'); return; }
    var t = (v.currentTime || 0) - S.offset;
    var idx = findCue(t);
    if (idx !== renderedIdx) {
      renderedIdx = idx;
      lastCueIdx = idx >= 0 ? idx : lastCueIdx;
      if (idx >= 0) {
        els.line.textContent = cues[idx].text;
        els.line.style.fontSize = S.size + 'px';
        els.layer.classList.add('show');
      } else {
        els.layer.classList.remove('show');
      }
    } else if (idx >= 0) {
      els.line.style.fontSize = S.size + 'px';
    }
  }

  function startTicker() {
    syncTicker();
  }

  function toast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { els.toast.classList.remove('show'); }, 2200);
  }

  function fmtOffset() {
    var ms = Math.round(S.offset * 1000);
    return (ms > 0 ? '+' : '') + ms + ' ms';
  }

  function updateUi() {
    if (!els.btn) return;
    els.btn.classList.toggle('is-on', cues.length > 0);
    if (els.name) {
      els.name.textContent = cues.length && fileName ? ('已加载：' + fileName + '（' + cues.length + ' 条）') : '未选择字幕文件';
      els.name.classList.toggle('on', cues.length > 0);
    }
    if (els.sizeVal) els.sizeVal.textContent = S.size + 'px';
    if (els.offVal) els.offVal.textContent = fmtOffset();
    if (els.clear) els.clear.hidden = !cues.length;
  }

  /* ---------------- 行为 ---------------- */
  function loadFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var txt = decodeBuffer(reader.result);
        var parsed = parseSubtitle(txt, file.name);
        if (!parsed.length) { toast('没有识别到字幕内容（仅支持 SRT / VTT / ASS）'); return; }
        cues = parsed;
        fileName = file.name;
        lastCueIdx = -1;
        renderedIdx = -1;
        var v = getVideo();
        currentSrc = v ? (v.currentSrc || v.src || '') : '';
        updateUi();
        syncNativeTrack();
        syncTicker();
        toast('已加载字幕：' + file.name + '（' + cues.length + ' 条）');
        renderTick();
      } catch (e) {
        toast('字幕解析失败：' + (e && e.message ? e.message : '未知错误'));
      }
    };
    reader.onerror = function () { toast('读取字幕文件失败'); };
    reader.readAsArrayBuffer(file);
  }

  function clearSubs() {
    cues = []; fileName = ''; renderedIdx = -1; lastCueIdx = -1;
    if (els.line) els.line.textContent = '';
    if (els.layer) els.layer.classList.remove('show');
    clearNativeTrack();
    stopTicker();
    updateUi();
    toast('已关闭外挂字幕');
  }

  function buildUi(player) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cvsub-btn';
    btn.setAttribute('aria-label', '外挂字幕');
    btn.innerHTML = '<i class="cvsub-dot"></i><span>字幕</span>';

    var layer = document.createElement('div');
    layer.className = 'cvsub-layer';
    var line = document.createElement('div');
    line.className = 'cvsub-line';
    layer.appendChild(line);

    var panel = document.createElement('div');
    panel.className = 'cvsub-panel';
    panel.hidden = true;
    panel.innerHTML = [
      '<div class="cvsub-hd"><b>外挂字幕</b><button type="button" class="cvsub-x" aria-label="关闭面板">✕</button></div>',
      '<div class="cvsub-name">未选择字幕文件</div>',
      '<label class="cvsub-pick">选择字幕文件（.srt / .ass / .vtt）<input type="file" accept=".srt,.ass,.ssa,.vtt,text/plain,text/vtt" hidden></label>',
      '<div class="cvsub-row"><span class="lb">字幕字号</span><span class="cvsub-step"><button type="button" data-act="size-">A−</button><span class="cvsub-val cvsub-size">20px</span><button type="button" data-act="size+">A+</button></span></div>',
      '<div class="cvsub-row"><span class="lb">时间延迟</span><span class="cvsub-step"><button type="button" data-act="off-">−0.5s</button><span class="cvsub-val cvsub-off">0 ms</span><button type="button" data-act="off+">+0.5s</button></span></div>',
      '<button type="button" class="cvsub-clear" hidden>关闭当前字幕</button>'
    ].join('');

    var toastEl = document.createElement('div');
    toastEl.className = 'cvsub-toast';

    // 阻止事件冒泡到播放器手势层
    [btn, panel].forEach(function (el) {
      ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click'].forEach(function (ev) {
        el.addEventListener(ev, function (e) { e.stopPropagation(); }, false);
      });
    });

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      panel.hidden = !panel.hidden;
    });
    panel.querySelector('.cvsub-x').addEventListener('click', function () { panel.hidden = true; });
    panel.querySelector('input[type=file]').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) loadFile(f);
      e.target.value = '';
    });
    panel.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-act]') : null;
      if (!b) {
        if (e.target.classList && e.target.classList.contains('cvsub-clear')) clearSubs();
        return;
      }
      var act = b.getAttribute('data-act');
      if (act === 'size-') S.size = Math.max(12, S.size - 2);
      else if (act === 'size+') S.size = Math.min(44, S.size + 2);
      else if (act === 'off-') S.offset = Math.round((S.offset - 0.5) * 10) / 10;
      else if (act === 'off+') S.offset = Math.round((S.offset + 0.5) * 10) / 10;
      save();
      updateUi();
      if (act === 'off-' || act === 'off+') syncNativeTrack();
      renderedIdx = -2;
      renderTick();
    });

    els = {
      btn: btn, layer: layer, line: line, panel: panel, toast: toastEl,
      name: panel.querySelector('.cvsub-name'),
      sizeVal: panel.querySelector('.cvsub-size'),
      offVal: panel.querySelector('.cvsub-off'),
      clear: panel.querySelector('.cvsub-clear')
    };
    root = player;
    player.appendChild(layer);
    var slot = player.querySelector('#cv-ios-tools-slot');
    if (slot) slot.appendChild(btn);
    else player.appendChild(btn);
    player.appendChild(panel);
    player.appendChild(toastEl);
    updateUi();
  }

  function isPlayRoute() {
    return /^#\/play\//.test(location.hash || '');
  }

  function ensure() {
    var player = document.querySelector('.player');
    if (!player) {
      if (root) { root = null; els = {}; bindVideoEvents(null); stopTicker(); }
      return false;
    }
    if (root !== player || !document.documentElement.contains(els.btn)) {
      // 旧节点随旧 player 一起销毁；若残留则清掉
      try {
        var olds = document.querySelectorAll('.cvsub-btn,.cvsub-layer,.cvsub-panel,.cvsub-toast');
        for (var i = 0; i < olds.length; i++) {
          if (olds[i].parentNode !== player) olds[i].parentNode.removeChild(olds[i]);
        }
      } catch (_) {}
      buildUi(player);
    }
    bindVideoEvents(getVideo());
    syncTicker();
    return true;
  }

  injectStyle();
  var moActive = false;
  var mo = new MutationObserver(function () {
    if (mo._t) return;
    mo._t = setTimeout(function () {
      mo._t = 0;
      if (ensure() && getVideo() && moActive) {
        try { mo.disconnect(); moActive = false; } catch (_) {}
      }
      renderTick();
    }, 80);
  });
  function syncRoute() {
    if (isPlayRoute()) {
      var ready = ensure() && !!getVideo();
      if (!ready && !moActive && document.body) {
        try { mo.observe(document.body, { childList: true, subtree: true }); moActive = true; } catch (_) {}
      }
    } else {
      if (moActive) { try { mo.disconnect(); moActive = false; } catch (_) {} }
      if (root) { root = null; els = {}; bindVideoEvents(null); stopTicker(); }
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
  }
  if (document.body) boot();
  else document.addEventListener('DOMContentLoaded', boot, { once: true });
})();