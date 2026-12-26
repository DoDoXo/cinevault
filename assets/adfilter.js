/* 幕境 LUMIÈRE · 片源内嵌广告过滤（HLS 播放列表广告分段剥离）
 * 部分片源会在 m3u8 里插入由 #EXT-X-DISCONTINUITY 包裹的短视频段（棋牌广告等）：
 *   特征：分段目录和正片不同 / 同一批分段在片中和片尾重复出现 / 带 #EXT-X-KEY:METHOD=NONE / 时长短
 * 在 hls.js 加载播放列表时把这些分段剥离，正片时间线自动衔接，片源本身无需改动。
 * 对外暴露 window.__cvFilterHls(text, baseUrl) -> 处理后的 m3u8 文本（无广告时原样返回）。
 */
(function () {
  if (window.__cvFilterHls) return;

  var RE_EXTINF = /^#EXTINF:\s*([0-9.]+)/i;
  var RE_DISC = /^#EXT-X-DISCONTINUITY\s*$/i;
  var RE_HTTP = /^https?:\/\//i;
  var RE_ENDLIST = /^#EXT-X-ENDLIST\s*$/i;

  function dirOf(u) {
    var s = String(u || '').trim().replace(/[?#].*$/, '');
    if (!s) return '';
    if (RE_HTTP.test(s)) {
      var m = /^(https?:\/\/[^/]+)(\/.*)?$/i.exec(s);
      if (!m) return s;
      var rest = m[2] || '/';
      var i = rest.lastIndexOf('/');
      return m[1].toLowerCase() + (i >= 0 ? rest.slice(0, i + 1) : '/');
    }
    var j = s.lastIndexOf('/');
    return j >= 0 ? s.slice(0, j + 1) : '.';
  }

  function parseBlocks(text) {
    var lines = String(text || '').split(/\r?\n/);
    var blocks = [];
    var cur = { lines: [], discBefore: false };
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (RE_DISC.test(ln)) {
        if (cur.lines.length) {
          blocks.push(cur);
          cur = { lines: [], discBefore: true };
        } else {
          cur.discBefore = true;
        }
        continue;
      }
      cur.lines.push(ln);
    }
    if (cur.lines.length) blocks.push(cur);
    return blocks;
  }

  function readBlock(b) {
    var segs = [];
    var dur = null;
    var hasKeyNone = false;
    var hasCue = false;
    for (var i = 0; i < b.lines.length; i++) {
      var ln = b.lines[i];
      var m = RE_EXTINF.exec(ln);
      if (m) { dur = parseFloat(m[1]) || 0; continue; }
      var up = ln.trim().toUpperCase();
      if (up.indexOf('#EXT-X-KEY') === 0 && up.indexOf('METHOD=NONE') >= 0) hasKeyNone = true;
      if (up.indexOf('#EXT-X-CUE-OUT') === 0 || up.indexOf('#EXT-X-CUE-IN') === 0) hasCue = true;
      var s = ln.trim();
      if (s && s.charAt(0) !== '#') {
        segs.push({ dur: dur == null ? 0 : dur, url: s, dir: dirOf(s) });
        dur = null;
      }
    }
    b.segs = segs;
    b.hasKeyNone = hasKeyNone;
    b.hasCue = hasCue;
    var total = 0;
    for (var k = 0; k < segs.length; k++) total += segs[k].dur;
    b.dur = total;
    return b;
  }

  function filterText(text) {
    if (!text || text.indexOf('#EXTINF') < 0 || text.indexOf('#EXT-X-DISCONTINUITY') < 0) return null;
    var blocks = parseBlocks(text);
    var allSegs = [];
    var dirCount = {};
    var urlCount = {};
    var hasEndlist = false;
    var i, k;
    for (i = 0; i < blocks.length; i++) {
      readBlock(blocks[i]);
      for (k = 0; k < blocks[i].lines.length; k++) {
        if (RE_ENDLIST.test(blocks[i].lines[k])) hasEndlist = true;
      }
      for (k = 0; k < blocks[i].segs.length; k++) {
        var sg = blocks[i].segs[k];
        allSegs.push(sg);
        dirCount[sg.dir] = (dirCount[sg.dir] || 0) + 1;
        urlCount[sg.url] = (urlCount[sg.url] || 0) + 1;
      }
    }
    if (!allSegs.length) return null;

    // 正片主目录：出现次数最多的分段目录
    var mainDir = '';
    var best = -1;
    for (var d in dirCount) {
      if (dirCount[d] > best) { best = dirCount[d]; mainDir = d; }
    }

    // 标记广告块
    var removed = 0;
    var removedSeconds = 0;
    var segBlocks = [];
    for (i = 0; i < blocks.length; i++) if (blocks[i].segs.length) segBlocks.push(i);
    for (var bi = 0; bi < segBlocks.length; bi++) {
      var idx = segBlocks[bi];
      var b = blocks[idx];
      var n = b.segs.length;
      var diff = 0, dup = 0;
      for (k = 0; k < n; k++) {
        if (b.segs[k].dir !== mainDir) diff++;
        if (urlCount[b.segs[k].url] > 1) dup++;
      }
      var nextIdx = bi + 1 < segBlocks.length ? segBlocks[bi + 1] : -1;
      var nextDisc = nextIdx >= 0 ? !!blocks[nextIdx].discBefore : false;
      var isolated = !!b.discBefore || nextDisc;
      var ad = false;
      if (b.hasCue) ad = true;
      else if (isolated && n > 0 && n <= 60 && b.dur <= 180 && diff === n) {
        // 整块都在别的目录 + 时长很短 + 被 DISCONTINUITY 隔离
        if (dup === n || b.hasKeyNone || b.dur <= 45) ad = true;
      } else if (isolated && n >= 2 && n <= 60 && b.dur <= 180 && dup === n) {
        // 同一批分段在片中出现多次（片头/片中/片尾重复插播）
        ad = true;
      }
      if (ad) {
        b.ad = true;
        removed++;
        removedSeconds += b.dur;
      }
    }
    if (!removed) return null;

    // 重新拼装：移除广告块及其相邻的 DISCONTINUITY 标记
    var out = [];
    var firstSegBlock = segBlocks.length ? segBlocks[0] : -1;
    for (i = 0; i < blocks.length; i++) {
      if (i === firstSegBlock) break;
      for (k = 0; k < blocks[i].lines.length; k++) out.push(blocks[i].lines[k]);
    }
    var prevKept = -1;
    var removedSince = false;
    for (var si = 0; si < segBlocks.length; si++) {
      var id = segBlocks[si];
      var blk = blocks[id];
      if (blk.ad) { removedSince = true; continue; }
      if (prevKept >= 0) {
        if (!removedSince && blk.discBefore) out.push('#EXT-X-DISCONTINUITY');
      }
      for (k = 0; k < blk.lines.length; k++) {
        if (RE_ENDLIST.test(blk.lines[k])) continue; // 结尾统一补
        out.push(blk.lines[k]);
      }
      prevKept = id;
      removedSince = false;
    }
    if (hasEndlist) out.push('#EXT-X-ENDLIST');
    var result = out.join('\n');
    if (result.indexOf('#EXTINF') < 0) return null;
    filterText.lastRemoved = removed;
    filterText.lastRemovedSeconds = removedSeconds;
    return result;
  }

  var toastAt = 0;
  function showToast(seconds) {
    try {
      if (Date.now() - toastAt < 20000) return;
      toastAt = Date.now();
      var t = document.createElement('div');
      t.textContent = '已自动跳过片源内嵌广告（约 ' + seconds + ' 秒）';
      t.style.cssText = 'position:fixed;left:50%;bottom:calc(120px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:12050;' +
        'padding:8px 14px;border-radius:999px;background:rgba(20,22,30,.92);border:1px solid rgba(255,255,255,.12);color:#fff;' +
        'font:13px/1.3 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;pointer-events:none;opacity:0;transition:opacity .25s ease;white-space:nowrap;max-width:92vw';
      (document.body || document.documentElement).appendChild(t);
      requestAnimationFrame(function () { t.style.opacity = '1'; });
      setTimeout(function () { t.style.opacity = '0'; setTimeout(function () { try { t.remove(); } catch (_) {} }, 300); }, 2600);
    } catch (_) {}
  }
  window.addEventListener('cv:ads-filtered', function (e) {
    var d = (e && e.detail) || {};
    if (d.seconds > 0) showToast(d.seconds);
  });

  window.__cvFilterHls = function (text) {
    try {
      var before = text;
      var out = filterText(text);
      if (!out) return before;
      if (out === before) return before;
      window.__cvAdFilter = { removed: filterText.lastRemoved || 0, seconds: Math.round(filterText.lastRemovedSeconds || 0), at: Date.now() };
      try { window.dispatchEvent(new CustomEvent('cv:ads-filtered', { detail: window.__cvAdFilter })); } catch (_) {}
      return out;
    } catch (_) {
      return text;
    }
  };
})();