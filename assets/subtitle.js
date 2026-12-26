/* 幕境 LUMIÈRE · 进阶外挂字幕（SRT / VTT / ASS / SSA）
 * - 支持双字幕同屏（主字幕 + 副字幕）并同步合并写入 iOS 原生 WebVTT <track>
 * - 支持 HDR 护眼柔光字幕模式（auto/on/off，暗室观影防刺眼）
 * - 支持在线字幕搜索（可选 OpenSubtitles API Key + 免 Key 公开字幕代理检索 + URL 直载）
 * - 纯前端解析、按播放页路由与视频事件驱动（非播放页零定时器开销） */
(function () {
  'use strict';
  if (window.__cvSubtitleInit) return;
  window.__cvSubtitleInit = true;

  var LS_KEY = 'cv.subtitle.v1';
  var LS_OS_KEY = 'cv.osApiKey';
  var S = { size: 20, offset: 0, hdrSoft: 'auto' };
  try {
    var saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      if (typeof saved.size === 'number' && saved.size >= 12 && saved.size <= 44) S.size = saved.size;
      if (typeof saved.offset === 'number' && isFinite(saved.offset)) S.offset = saved.offset;
      if (saved.hdrSoft === 'on' || saved.hdrSoft === 'off' || saved.hdrSoft === 'auto') S.hdrSoft = saved.hdrSoft;
    }
  } catch (_) {}

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (_) {}
  }

  /* ---------------- 样式（Apple TV+ 静奢黑曜纯白风） ---------------- */
  function injectStyle() {
    if (typeof document === 'undefined' || document.getElementById('cvsub-style')) return;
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
      '.cvsub-layer{position:absolute;left:0;right:0;bottom:11%;z-index:3;pointer-events:none;text-align:center;padding:0 6%;display:flex;flex-direction:column;align-items:center;gap:4px;opacity:0;transition:opacity .12s}',
      '.cvsub-layer.show{opacity:1}',
      '.cvsub-line{display:inline-block;max-width:100%;white-space:pre-wrap;word-break:break-word;font-weight:600;line-height:1.32;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.95),0 0 8px rgba(0,0,0,.75);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif}',
      '.cvsub-line2{display:inline-block;max-width:100%;white-space:pre-wrap;word-break:break-word;font-weight:500;line-height:1.28;color:#dce3ef;opacity:.92;text-shadow:0 1px 2px rgba(0,0,0,.95),0 0 6px rgba(0,0,0,.75);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif}',
      '.cvsub-layer.is-hdr-soft .cvsub-line{color:#c4cbd6;opacity:.9}',
      '.cvsub-layer.is-hdr-soft .cvsub-line2{color:#a8b2c2;opacity:.82}',
      '.cvsub-panel{position:absolute;z-index:22;top:calc(env(safe-area-inset-top,0px) + 144px);right:calc(env(safe-area-inset-right,0px) + 12px);width:min(312px,calc(100vw - 24px));max-height:76dvh;overflow-y:auto;box-sizing:border-box;background:rgba(9,13,21,.96);border:1px solid rgba(255,255,255,.16);border-radius:16px;padding:12px 12px 10px;color:#e8edf7;font-size:12.5px;line-height:1.4;box-shadow:0 14px 44px rgba(0,0,0,.55);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);touch-action:manipulation}',
      '.cvsub-panel[hidden]{display:none}',
      '.cvsub-panel .cvsub-hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}',
      '.cvsub-panel .cvsub-hd b{font-size:13px;font-weight:650;letter-spacing:.02em}',
      '.cvsub-panel .cvsub-x{width:26px;height:26px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#cfd6e4;font-size:14px;line-height:1;cursor:pointer}',
      '.cvsub-tabs{display:flex;gap:6px;margin-bottom:8px}',
      '.cvsub-tab{flex:1;height:28px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#b9c3d4;font-size:11.5px;cursor:pointer}',
      '.cvsub-tab.on{background:#fff;border-color:#fff;color:#07090f;font-weight:650}',
      '.cvsub-panel .cvsub-name{font-size:11.5px;color:#93a0b5;margin:0 0 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.cvsub-panel .cvsub-name.on{color:#f4f7fc}',
      '.cvsub-pick-row{display:flex;gap:6px;margin-bottom:8px}',
      '.cvsub-panel .cvsub-pick{flex:1;display:flex;align-items:center;justify-content:center;height:36px;padding:0 8px;border-radius:10px;background:#ffffff;color:#07090f;font-size:12px;font-weight:650;cursor:pointer;text-align:center}',
      '.cvsub-panel .cvsub-pick.sec{background:rgba(255,255,255,.08);color:#e8edf7;border:1px solid rgba(255,255,255,.16);font-weight:500}',
      '.cvsub-panel .cvsub-pick:active{filter:brightness(.92)}',
      '.cvsub-panel .cvsub-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid rgba(255,255,255,.07)}',
      '.cvsub-panel .cvsub-row:first-of-type{border-top:0}',
      '.cvsub-panel .cvsub-row .lb{color:#c3ccdb;font-size:12px;white-space:nowrap}',
      '.cvsub-panel .cvsub-step{display:inline-flex;align-items:center;gap:6px}',
      '.cvsub-panel .cvsub-step button{min-width:30px;height:28px;padding:0 8px;border-radius:8px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);color:#e8edf7;font-size:12.5px;line-height:1;cursor:pointer}',
      '.cvsub-panel .cvsub-step button.on{background:#fff;border-color:#fff;color:#07090f;font-weight:650}',
      '.cvsub-panel .cvsub-val{min-width:48px;text-align:center;font-variant-numeric:tabular-nums;color:#fff;font-size:12px}',
      '.cvsub-panel .cvsub-clear{width:100%;height:30px;margin-top:6px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:transparent;color:#ffb4b4;font-size:12px;cursor:pointer}',
      '.cvsub-panel .cvsub-clear[hidden]{display:none}',
      '.cvsub-search-box{display:flex;gap:6px;margin-bottom:8px}',
      '.cvsub-search-box input{flex:1;min-width:0;height:32px;padding:0 9px;border-radius:8px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#fff;font-size:12px}',
      '.cvsub-search-box button{height:32px;padding:0 11px;border-radius:8px;border:0;background:#fff;color:#07090f;font-size:12px;font-weight:650;cursor:pointer}',
      '.cvsub-res{display:flex;flex-direction:column;gap:5px;max-height:180px;overflow-y:auto}',
      '.cvsub-res-item{display:flex;align-items:center;gap:6px;padding:7px 8px;border-radius:9px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09);font-size:11.5px}',
      '.cvsub-res-item span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.cvsub-res-item button{flex:none;height:24px;padding:0 8px;border-radius:6px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:#fff;font-size:11px;cursor:pointer}',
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

  function fmtVttTime(sec) {
    var t = Math.max(0, Number(sec) || 0);
    var h = Math.floor(t / 3600);
    var m = Math.floor((t % 3600) / 60);
    var s = Math.floor(t % 60);
    var ms = Math.round((t - Math.floor(t)) * 1000);
    if (ms >= 1000) { s += 1; ms -= 1000; }
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + '.' + String(ms).padStart(3, '0');
  }

  function buildMergedVtt(primary, secondary, offsetSec) {
    var all = [];
    (primary || []).forEach(function (c) { all.push({ s: c.s + offsetSec, e: c.e + offsetSec, text: c.text, rank: 0 }); });
    (secondary || []).forEach(function (c) { all.push({ s: c.s + offsetSec, e: c.e + offsetSec, text: c.text, rank: 1 }); });
    all.sort(function (a, b) { return a.s - b.s || a.rank - b.rank; });
    var lines = ['WEBVTT', ''];
    for (var i = 0; i < all.length; i++) {
      if (all[i].e <= 0) continue;
      lines.push(fmtVttTime(Math.max(0, all[i].s)) + ' --> ' + fmtVttTime(all[i].e));
      lines.push(all[i].text);
      lines.push('');
    }
    return lines.join('\n');
  }

  /* ---------------- 运行时状态 ---------------- */
  var cues = [];
  var cues2 = [];
  var fileName = '';
  var fileName2 = '';
  var currentSrc = '';
  var lastCueIdx = -1;
  var lastCueIdx2 = -1;
  var renderedKey = '';
  var root = null;
  var els = {};
  var tickTimer = null;
  var boundVideo = null;
  var nativeTrackUrl = '';

  function getVideo() {
    var r = root || document.querySelector('.player');
    return r ? r.querySelector('video') : null;
  }

  function isHdrActive() {
    if (S.hdrSoft === 'on') return true;
    if (S.hdrSoft === 'off') return false;
    try {
      var ttl = document.querySelector('.player .ttl, .player .ios-native-ttl');
      var txt = (ttl && ttl.textContent) || '';
      return /\b(?:hdr10?\+?|hlg|dolby|dv)\b|杜比视界/i.test(txt);
    } catch (_) { return false; }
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
      if (!vid || (!cues.length && !cues2.length)) return;
      var vtt = buildMergedVtt(cues, cues2, S.offset);
      var blob = new Blob([vtt], { type: 'text/vtt;charset=utf-8' });
      nativeTrackUrl = URL.createObjectURL(blob);
      var tr = document.createElement('track');
      tr.className = 'cvsub-native-track';
      tr.kind = 'subtitles';
      tr.srclang = 'zh';
      tr.label = fileName2 ? (fileName + ' + ' + fileName2) : (fileName || '外挂字幕');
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
    if ((cues.length > 0 || cues2.length > 0) && root && els.layer) {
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

  function findCueIn(list, t, hint) {
    var n = list.length;
    if (!n) return -1;
    for (var i = Math.max(0, hint - 1); i < Math.min(n, hint + 4); i++) {
      if (t >= list[i].s && t < list[i].e) return i;
    }
    var lo = 0, hi = n - 1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (t < list[mid].s) hi = mid - 1;
      else if (t >= list[mid].e) lo = mid + 1;
      else return mid;
    }
    return -1;
  }

  function renderTick() {
    if (!els.layer) return;
    var v = getVideo();
    if (!v) { els.layer.classList.remove('show'); return; }
    if ((cues.length || cues2.length) && currentSrc && v.currentSrc !== currentSrc && v.src !== currentSrc) {
      if (v.currentSrc || v.src) {
        cues = []; cues2 = []; fileName = ''; fileName2 = ''; lastCueIdx = -1; lastCueIdx2 = -1; renderedKey = '';
        els.layer.classList.remove('show');
        clearNativeTrack(v);
        stopTicker();
        updateUi();
      }
    }
    if (!cues.length && !cues2.length) { els.layer.classList.remove('show'); return; }
    els.layer.classList.toggle('is-hdr-soft', isHdrActive());
    var t = (v.currentTime || 0) - S.offset;
    var i1 = findCueIn(cues, t, lastCueIdx);
    var i2 = findCueIn(cues2, t, lastCueIdx2);
    if (i1 >= 0) lastCueIdx = i1;
    if (i2 >= 0) lastCueIdx2 = i2;
    var key = i1 + '|' + i2 + '|' + S.size;
    if (key !== renderedKey) {
      renderedKey = key;
      if (i1 >= 0 || i2 >= 0) {
        els.line.textContent = i1 >= 0 ? cues[i1].text : '';
        els.line.style.fontSize = S.size + 'px';
        els.line.style.display = i1 >= 0 ? 'inline-block' : 'none';
        els.line2.textContent = i2 >= 0 ? cues2[i2].text : '';
        els.line2.style.fontSize = Math.max(11, Math.round(S.size * 0.82)) + 'px';
        els.line2.style.display = i2 >= 0 ? 'inline-block' : 'none';
        els.layer.classList.add('show');
      } else {
        els.layer.classList.remove('show');
      }
    }
  }

  function toast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { els.toast.classList.remove('show'); }, 2400);
  }

  function fmtOffset() {
    var ms = Math.round(S.offset * 1000);
    return (ms > 0 ? '+' : '') + ms + ' ms';
  }

  function updateUi() {
    if (!els.btn) return;
    var active = cues.length > 0 || cues2.length > 0;
    els.btn.classList.toggle('is-on', active);
    if (els.name) {
      var parts = [];
      if (cues.length) parts.push('主：' + fileName + '（' + cues.length + '条）');
      if (cues2.length) parts.push('副：' + fileName2 + '（' + cues2.length + '条）');
      els.name.textContent = parts.length ? parts.join(' · ') : '未选择字幕文件（支持双语同屏）';
      els.name.classList.toggle('on', active);
    }
    if (els.sizeVal) els.sizeVal.textContent = S.size + 'px';
    if (els.offVal) els.offVal.textContent = fmtOffset();
    if (els.hdrBtn) {
      els.hdrBtn.textContent = S.hdrSoft === 'auto' ? '自动' : S.hdrSoft === 'on' ? '开启' : '关闭';
      els.hdrBtn.classList.toggle('on', S.hdrSoft === 'on' || (S.hdrSoft === 'auto' && isHdrActive()));
    }
    if (els.clear) els.clear.hidden = !active;
  }

  function applyParsed(parsed, name, isSecondary) {
    if (!parsed || !parsed.length) { toast('未识别到有效字幕（支持 SRT / VTT / ASS）'); return false; }
    if (isSecondary) { cues2 = parsed; fileName2 = name; lastCueIdx2 = -1; }
    else { cues = parsed; fileName = name; lastCueIdx = -1; }
    renderedKey = '';
    var v = getVideo();
    currentSrc = v ? (v.currentSrc || v.src || '') : '';
    updateUi();
    syncNativeTrack();
    syncTicker();
    toast((isSecondary ? '已加载副字幕：' : '已加载主字幕：') + name + '（' + parsed.length + ' 条）');
    renderTick();
    return true;
  }

  function loadFile(file, isSecondary) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var txt = decodeBuffer(reader.result);
        applyParsed(parseSubtitle(txt, file.name), file.name, isSecondary);
      } catch (e) {
        toast('字幕解析失败：' + (e && e.message ? e.message : '未知错误'));
      }
    };
    reader.onerror = function () { toast('读取字幕文件失败'); };
    reader.readAsArrayBuffer(file);
  }

  function clearSubs() {
    cues = []; cues2 = []; fileName = ''; fileName2 = ''; renderedKey = ''; lastCueIdx = -1; lastCueIdx2 = -1;
    if (els.line) els.line.textContent = '';
    if (els.line2) els.line2.textContent = '';
    if (els.layer) els.layer.classList.remove('show');
    clearNativeTrack();
    stopTicker();
    updateUi();
    toast('已关闭外挂字幕');
  }

  /* ---------------- 在线字幕搜索与 URL 直载 ---------------- */
  function proxyUrl(u) {
    var base = (/(\.pages\.dev|^yingxia\.cc\.cd)$/i.test(location.hostname) ? '/api/proxy?url=' : 'https://yingxia.cc.cd/api/proxy?url=');
    return base + encodeURIComponent(u);
  }

  async function loadSubtitleFromUrl(url, label, isSecondary) {
    var u = String(url || '').trim();
    if (!/^https?:\/\//i.test(u)) throw new Error('字幕链接无效');
    var res;
    try { res = await fetch(u); if (!res.ok) throw new Error('HTTP ' + res.status); }
    catch (_) { res = await fetch(proxyUrl(u)); if (!res.ok) throw new Error('HTTP ' + res.status); }
    var buf = await res.arrayBuffer();
    var txt = decodeBuffer(buf);
    if (!applyParsed(parseSubtitle(txt, label || u), label || '在线字幕.srt', isSecondary)) {
      throw new Error('下载内容非有效字幕');
    }
  }

  async function searchOnlineSubtitles(query) {
    var q = String(query || '').trim();
    if (!q) return [];
    if (/^https?:\/\//i.test(q)) {
      return [{ title: '直链字幕：' + q.split('/').pop(), lang: '直链', url: q }];
    }
    var osKey = '';
    try { osKey = String(localStorage.getItem(LS_OS_KEY) || '').trim(); } catch (_) {}
    // 1) 用户自填 OpenSubtitles API Key（高配额精确检索）
    if (osKey) {
      try {
        var r = await fetch('https://api.opensubtitles.com/api/v1/subtitles?languages=zh-cn,zh-tw,en&query=' + encodeURIComponent(q), {
          headers: { 'Api-Key': osKey, Accept: 'application/json' }
        });
        if (r.ok) {
          var j = await r.json();
          var items = (j.data || []).slice(0, 12).map(function (it) {
            var a = it.attributes || {};
            var f = (a.files && a.files[0]) || {};
            return {
              title: (a.release || f.file_name || q) + ' [' + (a.language || '') + ']',
              lang: a.language || '',
              fileId: f.file_id,
              osKey: osKey
            };
          }).filter(function (x) { return x.fileId; });
          if (items.length) return items;
        }
      } catch (_) {}
    }
    // 2) 免 Key 公共字幕检索（SubDL 公开检索接口，走同源代理防跨域）
    try {
      var r2 = await fetch(proxyUrl('https://api.subdl.com/api/v1/subtitles?film_name=' + encodeURIComponent(q) + '&languages=ZH,ZH_BG,EN'));
      if (r2.ok) {
        var j2 = await r2.json();
        var list = (j2.subtitles || []).slice(0, 10).map(function (s) {
          var dl = s.url ? ('https://dl.subdl.com' + s.url) : '';
          return { title: (s.release_name || s.name || q) + (s.lang ? ' [' + s.lang + ']' : ''), lang: s.lang || '', url: dl };
        }).filter(function (x) { return x.url; });
        if (list.length) return list;
      }
    } catch (_) {}
    // 3) 兜底：OpenSubtitles 公开检索镜像（rest.opensubtitles.org）
    try {
      var r3 = await fetch(proxyUrl('https://rest.opensubtitles.org/search/query-' + encodeURIComponent(q) + '/sublanguageid-chi,zht,eng'));
      if (r3.ok) {
        var j3 = await r3.json();
        if (Array.isArray(j3)) {
          return j3.slice(0, 10).map(function (s) {
            var dl = String(s.SubDownloadLink || '').replace(/\.gz$/i, '');
            return { title: (s.SubFileName || s.MovieReleaseName || q) + ' [' + (s.LanguageName || '') + ']', lang: s.LanguageName || '', url: dl };
          }).filter(function (x) { return x.url; });
        }
      }
    } catch (_) {}
    return [];
  }

  async function downloadOsSubtitle(fileId, apiKey, title, isSecondary) {
    var r = await fetch('https://api.opensubtitles.com/api/v1/download', {
      method: 'POST',
      headers: { 'Api-Key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ file_id: fileId })
    });
    if (!r.ok) throw new Error('OpenSubtitles 下载接口返回 HTTP ' + r.status);
    var j = await r.json();
    if (!j || !j.link) throw new Error('未获取到字幕下载链接');
    return loadSubtitleFromUrl(j.link, title, isSecondary);
  }

  function currentMovieTitle() {
    try {
      var el = document.querySelector('.player .ttl b, .player .ios-native-ttl b');
      return (el && el.textContent || '').replace(/加载中…/, '').trim();
    } catch (_) { return ''; }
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
    var line2 = document.createElement('div');
    line2.className = 'cvsub-line2';
    layer.appendChild(line);
    layer.appendChild(line2);

    var panel = document.createElement('div');
    panel.className = 'cvsub-panel';
    panel.hidden = true;
    panel.innerHTML = [
      '<div class="cvsub-hd"><b>外挂与双语字幕</b><button type="button" class="cvsub-x" aria-label="关闭面板">✕</button></div>',
      '<div class="cvsub-tabs"><button type="button" class="cvsub-tab on" data-tab="local">本地 / 样式</button><button type="button" class="cvsub-tab" data-tab="online">在线搜字幕</button></div>',
      '<div class="cvsub-pane" data-pane="local">',
        '<div class="cvsub-name">未选择字幕文件</div>',
        '<div class="cvsub-pick-row">',
          '<label class="cvsub-pick">主字幕 (.srt/.ass)<input type="file" data-slot="1" accept=".srt,.ass,.ssa,.vtt,text/plain,text/vtt" hidden></label>',
          '<label class="cvsub-pick sec">+ 副字幕 (双语)<input type="file" data-slot="2" accept=".srt,.ass,.ssa,.vtt,text/plain,text/vtt" hidden></label>',
        '</div>',
        '<div class="cvsub-row"><span class="lb">字幕字号</span><span class="cvsub-step"><button type="button" data-act="size-">A−</button><span class="cvsub-val cvsub-size">20px</span><button type="button" data-act="size+">A+</button></span></div>',
        '<div class="cvsub-row"><span class="lb">时间延迟</span><span class="cvsub-step"><button type="button" data-act="off-">−0.5s</button><span class="cvsub-val cvsub-off">0 ms</span><button type="button" data-act="off+">+0.5s</button></span></div>',
        '<div class="cvsub-row"><span class="lb">HDR 柔光护眼</span><span class="cvsub-step"><button type="button" data-act="hdr" class="cvsub-hdr">自动</button></span></div>',
        '<button type="button" class="cvsub-clear" hidden>关闭全部外挂字幕</button>',
      '</div>',
      '<div class="cvsub-pane" data-pane="online" hidden>',
        '<div class="cvsub-search-box"><input type="text" class="cvsub-q" placeholder="片名或粘贴 .srt/.vtt 直链" /><button type="button" class="cvsub-go">搜索</button></div>',
        '<div class="cvsub-res"><div style="color:#8f9bb0;font-size:11.5px">点搜索自动查找字幕；也可直接粘贴 .srt/.vtt/.ass 链接加载。可在「我的 → 影库增强」填写 OpenSubtitles API Key 提升命中率。</div></div>',
      '</div>'
    ].join('');

    var toastEl = document.createElement('div');
    toastEl.className = 'cvsub-toast';

    [btn, panel].forEach(function (el) {
      ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click'].forEach(function (ev) {
        el.addEventListener(ev, function (e) { e.stopPropagation(); }, false);
      });
    });

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      panel.hidden = !panel.hidden;
      if (!panel.hidden) {
        var qIn = panel.querySelector('.cvsub-q');
        if (qIn && !qIn.value) qIn.value = currentMovieTitle();
      }
    });
    panel.querySelector('.cvsub-x').addEventListener('click', function () { panel.hidden = true; });

    panel.querySelectorAll('.cvsub-tab').forEach(function (tb) {
      tb.addEventListener('click', function () {
        var t = tb.getAttribute('data-tab');
        panel.querySelectorAll('.cvsub-tab').forEach(function (x) { x.classList.toggle('on', x === tb); });
        panel.querySelectorAll('.cvsub-pane').forEach(function (p) { p.hidden = p.getAttribute('data-pane') !== t; });
      });
    });

    panel.querySelectorAll('input[type=file]').forEach(function (inp) {
      inp.addEventListener('change', function (e) {
        var f = e.target.files && e.target.files[0];
        if (f) loadFile(f, inp.getAttribute('data-slot') === '2');
        e.target.value = '';
      });
    });

    var doSearch = function () {
      var qIn = panel.querySelector('.cvsub-q');
      var resBox = panel.querySelector('.cvsub-res');
      var q = (qIn && qIn.value || '').trim();
      if (!q) return;
      resBox.textContent = '搜索字幕中…';
      searchOnlineSubtitles(q).then(function (list) {
        resBox.textContent = '';
        if (!list.length) {
          resBox.textContent = '未找到匹配字幕（可换英文片名、在设置填写 OpenSubtitles Key，或直接粘贴字幕直链）';
          return;
        }
        list.forEach(function (it) {
          var row = document.createElement('div');
          row.className = 'cvsub-res-item';
          var sp = document.createElement('span');
          sp.textContent = it.title;
          var b1 = document.createElement('button');
          b1.type = 'button';
          b1.textContent = '主';
          var b2 = document.createElement('button');
          b2.type = 'button';
          b2.textContent = '副';
          var loadIt = function (sec) {
            toast('正在下载字幕…');
            var pr = it.fileId ? downloadOsSubtitle(it.fileId, it.osKey, it.title, sec) : loadSubtitleFromUrl(it.url, it.title, sec);
            pr.catch(function (err) { toast('加载失败：' + ((err && err.message) || '该源需解压或暂不可用')); });
          };
          b1.addEventListener('click', function () { loadIt(false); });
          b2.addEventListener('click', function () { loadIt(true); });
          row.appendChild(sp);
          row.appendChild(b1);
          row.appendChild(b2);
          resBox.appendChild(row);
        });
      }).catch(function () { resBox.textContent = '搜索失败，请检查网络或直接粘贴字幕 URL'; });
    };
    panel.querySelector('.cvsub-go').addEventListener('click', doSearch);
    panel.querySelector('.cvsub-q').addEventListener('keydown', function (e) { if (e.key === 'Enter') doSearch(); });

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
      else if (act === 'hdr') S.hdrSoft = S.hdrSoft === 'auto' ? 'on' : S.hdrSoft === 'on' ? 'off' : 'auto';
      save();
      updateUi();
      if (act === 'off-' || act === 'off+') syncNativeTrack();
      renderedKey = '';
      renderTick();
    });

    els = {
      btn: btn, layer: layer, line: line, line2: line2, panel: panel, toast: toastEl,
      name: panel.querySelector('.cvsub-name'),
      sizeVal: panel.querySelector('.cvsub-size'),
      offVal: panel.querySelector('.cvsub-off'),
      hdrBtn: panel.querySelector('.cvsub-hdr'),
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
  if (typeof document !== 'undefined') {
    if (document.body) boot();
    else document.addEventListener('DOMContentLoaded', boot, { once: true });
  }

  window.__cvSubtitle = {
    parse: parseSubtitle,
    buildMergedVtt: buildMergedVtt,
    state: function () { return { size: S.size, offset: S.offset, hdrSoft: S.hdrSoft, primary: cues.length, secondary: cues2.length }; }
  };
})();
