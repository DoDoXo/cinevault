/* 幕境 LUMIÈRE · 手机扫码遥控（复用同源 /watch-api/remote/<CODE>/ws）
 * - 纯原生 JS 实现标准 QR Code（Byte 模式, ECC-L, Version 1-6）SVG 渲染，0 外部 CDN 依赖，100% 符合 CSP
 * - 被控端（电脑 / 平板 / 电视浏览器）：打开二维码，实时接收手机端播放、进度、音量、倍速、切集、搜索推播指令
 * - 遥控端（手机扫码进入 #/remote/<CODE>）：Apple TV Remote 风格纯黑曜触控面板，可跨网远程控制与搜片推播
 */
(function () {
  'use strict';
  if (window.__cvRemote) return;

  /* ==================== 极简标准 QR Code 编码器（Version 1..6, ECC-L, Byte Mode） ==================== */
  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255];
  })();
  function gfMul(a, b) { return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]; }
  function rsPoly(deg) {
    var p = [1];
    for (var i = 0; i < deg; i++) {
      var next = new Array(p.length + 1).fill(0);
      for (var j = 0; j < p.length; j++) {
        next[j] ^= p[j];
        next[j + 1] ^= gfMul(p[j], GF_EXP[i]);
      }
      p = next;
    }
    return p;
  }
  function rsEncode(data, ecLen) {
    var gen = rsPoly(ecLen);
    var res = new Uint8Array(data.length + ecLen);
    res.set(data);
    for (var i = 0; i < data.length; i++) {
      var coef = res[i];
      if (coef !== 0) {
        for (var j = 1; j < gen.length; j++) res[i + j] ^= gfMul(gen[j], coef);
      }
    }
    return res.slice(data.length);
  }

  // Version 1..6 ECC-L single-block parameters: [version, size, totalDataBytes, ecBytes, alignPos]
  var QR_VERS = [
    [1, 21, 19, 7, []],
    [2, 25, 34, 10, [6, 18]],
    [3, 29, 55, 15, [6, 22]],
    [4, 33, 80, 20, [6, 26]],
    [5, 37, 108, 26, [6, 30]],
    [6, 41, 136, 18, [6, 34]] // v6-L has 2 blocks of 68 data + 18 ec
  ];

  function encodeQrMatrix(text) {
    var bytes = new TextEncoder().encode(String(text || ''));
    var spec = null;
    for (var i = 0; i < QR_VERS.length; i++) {
      if (bytes.length + 2 <= QR_VERS[i][2]) { spec = QR_VERS[i]; break; }
    }
    if (!spec) spec = QR_VERS[QR_VERS.length - 1];
    var ver = spec[0], size = spec[1], dataCap = spec[2], ecLen = spec[3], align = spec[4];
    var bits = [];
    function pushBits(v, n) { for (var k = n - 1; k >= 0; k--) bits.push((v >>> k) & 1); }
    pushBits(4, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (var bi = 0; bi < bytes.length && bi < dataCap - 2; bi++) pushBits(bytes[bi], 8);
    pushBits(0, Math.min(4, dataCap * 8 - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);
    var dataBytes = new Uint8Array(dataCap);
    for (var di = 0; di < bits.length / 8; di++) {
      var b = 0;
      for (var k = 0; k < 8; k++) b = (b << 1) | bits[di * 8 + k];
      dataBytes[di] = b;
    }
    var pad = [0xec, 0x11], pi = 0;
    for (var dj = bits.length / 8; dj < dataCap; dj++) dataBytes[dj] = pad[(pi++) & 1];

    var codewords;
    if (ver === 6) {
      var b1 = dataBytes.slice(0, 68), b2 = dataBytes.slice(68, 136);
      var e1 = rsEncode(b1, 18), e2 = rsEncode(b2, 18);
      codewords = new Uint8Array(172);
      var idx = 0;
      for (var m = 0; m < 68; m++) { codewords[idx++] = b1[m]; codewords[idx++] = b2[m]; }
      for (var n = 0; n < 18; n++) { codewords[idx++] = e1[n]; codewords[idx++] = e2[n]; }
    } else {
      var ec = rsEncode(dataBytes, ecLen);
      codewords = new Uint8Array(dataCap + ecLen);
      codewords.set(dataBytes, 0);
      codewords.set(ec, dataCap);
    }

    var mat = Array.from({ length: size }, function () { return new Int8Array(size); }); // 0 empty, 1 white, 2 black
    var isFunc = Array.from({ length: size }, function () { return new Uint8Array(size); });
    function setMod(r, c, dark, fn) {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      mat[r][c] = dark ? 2 : 1;
      if (fn) isFunc[r][c] = 1;
    }
    function drawFinder(r0, c0) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var r = r0 + dr, c = c0 + dc;
          if (r < 0 || c < 0 || r >= size || c >= size) continue;
          var dark = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(r, c, dark, true);
        }
      }
    }
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);
    for (var t = 8; t < size - 8; t++) {
      setMod(6, t, t % 2 === 0, true);
      setMod(t, 6, t % 2 === 0, true);
    }
    setMod(size - 8, 8, true, true);
    if (align.length === 2) {
      var ar = align[1], ac = align[1];
      for (var dr = -2; dr <= 2; dr++) {
        for (var dc = -2; dc <= 2; dc++) {
          setMod(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1, true);
        }
      }
    }
    // Reserve format info bits (ECC-L + mask 0 -> precomputed 15-bit format: 0x77c4)
    var fmt = 0x77c4;
    for (var fi = 0; fi < 15; fi++) {
      var bit = ((fmt >>> fi) & 1) === 1;
      if (fi < 6) setMod(fi, 8, bit, true);
      else if (fi < 8) setMod(fi + 1, 8, bit, true);
      else setMod(size - 15 + fi, 8, bit, true);
      if (fi < 8) setMod(8, size - 1 - fi, bit, true);
      else if (fi < 9) setMod(8, 15 - fi, bit, true);
      else setMod(8, 14 - fi, bit, true);
    }
    // Place data bits with mask 0 ((r + c) % 2 === 0)
    var bitIdx = 0;
    var up = true;
    for (var col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (var step = 0; step < size; step++) {
        var row = up ? (size - 1 - step) : step;
        for (var dx = 0; dx < 2; dx++) {
          var cc = col - dx;
          if (isFunc[row][cc]) continue;
          var val = 0;
          if (bitIdx < codewords.length * 8) {
            val = (codewords[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          if (((row + cc) & 1) === 0) val ^= 1;
          setMod(row, cc, val === 1, false);
        }
      }
      up = !up;
    }
    return { size: size, matrix: mat };
  }

  function qrSvg(text, px) {
    var qr = encodeQrMatrix(text);
    var n = qr.size;
    var qz = 3;
    var dim = n + qz * 2;
    var paths = [];
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (qr.matrix[r][c] === 2) paths.push('M' + (c + qz) + ',' + (r + qz) + 'h1v1h-1z');
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim + '" width="' + (px || 200) + '" height="' + (px || 200) + '" shape-rendering="crispEdges">' +
      '<rect width="100%" height="100%" fill="#ffffff" rx="2"/>' +
      '<path d="' + paths.join('') + '" fill="#07090f"/></svg>';
  }

  /* ==================== WebSocket 通道 ==================== */
  function wsBases() {
    var list = [];
    try {
      if (/^https?:$/.test(location.protocol)) {
        var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        list.push(proto + '//' + location.host + '/watch-api');
      }
    } catch (_) {}
    list.push('wss://yingxia.cc.cd/watch-api');
    list.push('wss://cinevault-watch.lidodoxoxo.workers.dev');
    return list.filter(function (v, i) { return v && list.indexOf(v) === i; });
  }

  function genCode() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var out = '';
    for (var i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function fmtSec(sec) {
    var t = Math.max(0, Math.floor(Number(sec) || 0));
    var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return h > 0 ? (h + ':' + p(m) + ':' + p(s)) : (p(m) + ':' + p(s));
  }

  /* ==================== 被控端（电脑 / 平板 / 电视） ==================== */
  var rx = { code: '', ws: null, peers: 0, timer: null, statusCb: null };

  function pushReceiverState() {
    if (!rx.ws || rx.ws.readyState !== 1) return;
    var api = window.__cvPlayerApi;
    var st = (api && typeof api.getStats === 'function') ? api.getStats() : null;
    try {
      rx.ws.send(JSON.stringify({
        type: 'r-state',
        state: st || { title: '幕境 LUMIÈRE · 待机中', epName: location.hash || '#/', playing: false, currentTime: 0, duration: 0, volume: 0.8, rate: 1 }
      }));
    } catch (_) {}
  }

  function handleRemoteCmd(msg) {
    if (!msg || msg.type !== 'r-cmd') return;
    var act = msg.action;
    var val = msg.value;
    var api = window.__cvPlayerApi;
    if (act === 'open' && val && val.hash) {
      location.hash = String(val.hash);
      return;
    }
    if (act === 'search' && val) {
      location.hash = '#/search?q=' + encodeURIComponent(String(val));
      return;
    }
    if (!api) return;
    if (act === 'toggle') api.toggle();
    else if (act === 'play') api.play();
    else if (act === 'pause') api.pause();
    else if (act === 'seekBy') api.seekBy(Number(val) || 0);
    else if (act === 'seek') api.seek(Number(val) || 0);
    else if (act === 'volume') api.setVolume(Number(val));
    else if (act === 'rate') api.setRate(Number(val) || 1);
    else if (act === 'next') api.nextEp();
    else if (act === 'prev') api.prevEp();
    else if (act === 'fs') api.toggleFs();
    setTimeout(pushReceiverState, 180);
  }

  function connectReceiver(code, baseIdx) {
    var bases = wsBases();
    var idx = baseIdx || 0;
    if (rx.ws) { try { rx.ws.close(); } catch (_) {} rx.ws = null; }
    rx.code = code;
    var url = bases[idx] + '/remote/' + encodeURIComponent(code) + '/ws';
    var ws = new WebSocket(url);
    rx.ws = ws;
    ws.onopen = function () {
      pushReceiverState();
      if (rx.timer) clearInterval(rx.timer);
      rx.timer = setInterval(pushReceiverState, 1800);
      if (rx.statusCb) rx.statusCb('已就绪 · 等待手机扫码连接');
    };
    ws.onmessage = function (ev) {
      var d;
      try { d = JSON.parse(ev.data); } catch (_) { return; }
      if (d.type === 'sys') {
        if (d.event === 'welcome') rx.peers = d.peers || 0;
        else if (d.event === 'peer-joined') { rx.peers++; pushReceiverState(); }
        else if (d.event === 'peer-left') rx.peers = Math.max(0, rx.peers - 1);
        if (rx.statusCb) rx.statusCb(rx.peers > 0 ? ('已连接 ' + rx.peers + ' 台遥控手机') : '已就绪 · 等待手机扫码连接');
        return;
      }
      if (d.type === 'r-req-state') { pushReceiverState(); return; }
      handleRemoteCmd(d);
    };
    ws.onerror = function () {
      if (idx + 1 < bases.length) connectReceiver(code, idx + 1);
    };
    ws.onclose = function () {
      if (rx.timer) { clearInterval(rx.timer); rx.timer = null; }
    };
  }

  function openReceiverModal() {
    var code = rx.code;
    if (!code) {
      try { code = sessionStorage.getItem('cv.remote.code') || ''; } catch (_) {}
      if (!/^[A-Z0-9]{6}$/.test(code)) {
        code = genCode();
        try { sessionStorage.setItem('cv.remote.code', code); } catch (_) {}
      }
    }
    if (!rx.ws || rx.ws.readyState > 1) connectReceiver(code, 0);
    var pairUrl = (location.origin || 'https://yingxia.cc.cd') + '/#/remote/' + code;

    var old = document.getElementById('cvrem-modal');
    if (old) old.remove();
    var mask = document.createElement('div');
    mask.id = 'cvrem-modal';
    mask.style.cssText = 'position:fixed;inset:0;z-index:2147483250;background:rgba(0,0,0,.72);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);display:flex;align-items:center;justify-content:center;padding:16px';
    var card = document.createElement('div');
    card.style.cssText = 'width:min(360px,100%);background:#0c1018;border:1px solid rgba(255,255,255,.16);border-radius:20px;padding:20px;color:#fff;text-align:center;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif';
    card.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">' +
        '<b style="font-size:16px">手机扫码遥控</b>' +
        '<button type="button" id="cvrem-x" style="width:28px;height:28px;border-radius:50%;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#fff;cursor:pointer">✕</button>' +
      '</div>' +
      '<div style="display:inline-block;padding:10px;border-radius:16px;background:#fff;margin-bottom:12px">' + qrSvg(pairUrl, 196) + '</div>' +
      '<div style="font-size:18px;font-weight:750;letter-spacing:.18em;margin-bottom:6px">' + code + '</div>' +
      '<div id="cvrem-st" style="font-size:12.5px;color:#8ee6b0;margin-bottom:12px">' + (rx.peers > 0 ? ('已连接 ' + rx.peers + ' 台遥控手机') : '已就绪 · 微信/相机扫一扫即可遥控') + '</div>' +
      '<div style="font-size:11.5px;color:#8f9bb0;margin-bottom:14px;line-height:1.5">支持跨网与局域网远程播放/暂停、进退、调音量、切集以及手机打字搜片直接推送到此屏幕。</div>' +
      '<div style="display:flex;gap:8px">' +
        '<button type="button" id="cvrem-copy" style="flex:1;height:40px;border-radius:12px;border:0;background:#fff;color:#07090f;font-size:13px;font-weight:700;cursor:pointer">复制遥控链接</button>' +
        '<button type="button" id="cvrem-new" style="height:40px;padding:0 14px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#fff;font-size:12.5px;cursor:pointer">换码</button>' +
      '</div>';
    mask.appendChild(card);
    mask.addEventListener('click', function (e) { if (e.target === mask) mask.remove(); });
    card.querySelector('#cvrem-x').addEventListener('click', function () { mask.remove(); });
    card.querySelector('#cvrem-copy').addEventListener('click', function () {
      try { navigator.clipboard.writeText(pairUrl); } catch (_) {}
      var b = card.querySelector('#cvrem-copy');
      b.textContent = '✓ 已复制链接';
      setTimeout(function () { b.textContent = '复制遥控链接'; }, 1500);
    });
    card.querySelector('#cvrem-new').addEventListener('click', function () {
      rx.code = '';
      try { sessionStorage.removeItem('cv.remote.code'); } catch (_) {}
      mask.remove();
      openReceiverModal();
    });
    rx.statusCb = function (txt) {
      var el = document.getElementById('cvrem-st');
      if (el) el.textContent = txt;
    };
    document.body.appendChild(mask);
  }

  /* ==================== 手机遥控器端（#/remote/<CODE>） ==================== */
  var ctrlWs = null;
  var ctrlRoot = null;

  function unmountController() {
    if (ctrlWs) { try { ctrlWs.close(); } catch (_) {} ctrlWs = null; }
    if (ctrlRoot) { ctrlRoot.remove(); ctrlRoot = null; }
  }

  function mountController(code) {
    unmountController();
    var root = document.createElement('div');
    root.id = 'cvrem-ctrl';
    root.style.cssText = 'position:fixed;inset:0;z-index:2147483100;background:#07090f;color:#f4f7fc;overflow-y:auto;padding:calc(16px + env(safe-area-inset-top,0px)) 16px calc(28px + env(safe-area-inset-bottom,0px));font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif';
    root.innerHTML =
      '<div style="max-width:420px;margin:0 auto;display:flex;flex-direction:column;gap:14px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between">' +
          '<div><div style="font-size:11px;letter-spacing:.12em;color:#8e9ab0">LUMIÈRE REMOTE</div><b style="font-size:18px">大屏遥控器 · ' + code + '</b></div>' +
          '<button type="button" id="cvrc-exit" style="height:32px;padding:0 12px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);color:#fff;font-size:12px;cursor:pointer">退出</button>' +
        '</div>' +
        '<div style="padding:14px;border-radius:16px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1)">' +
          '<div id="cvrc-conn" style="font-size:11.5px;color:#9aa5b8;margin-bottom:6px">正在连接大屏…</div>' +
          '<div id="cvrc-title" style="font-size:15px;font-weight:700;color:#fff;margin-bottom:4px">等待大屏回报状态</div>' +
          '<div id="cvrc-meta" style="font-size:12px;color:#9aa5b8;margin-bottom:10px">-- / --</div>' +
          '<input id="cvrc-seek" type="range" min="0" max="100" value="0" style="width:100%;accent-color:#ffffff" />' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:1fr 1.4fr 1fr;gap:10px;align-items:center">' +
          '<button type="button" data-act="seekBy" data-val="-10" style="height:56px;border-radius:16px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;font-size:14px;font-weight:600;cursor:pointer">−10s</button>' +
          '<button type="button" id="cvrc-play" data-act="toggle" style="height:64px;border-radius:18px;border:0;background:#ffffff;color:#07090f;font-size:16px;font-weight:750;cursor:pointer">播放 / 暂停</button>' +
          '<button type="button" data-act="seekBy" data-val="10" style="height:56px;border-radius:16px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;font-size:14px;font-weight:600;cursor:pointer">+10s</button>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">' +
          '<button type="button" data-act="prev" style="height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#fff;font-size:12.5px;cursor:pointer">上一集</button>' +
          '<button type="button" data-act="next" style="height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#fff;font-size:12.5px;cursor:pointer">下一集</button>' +
          '<button type="button" data-act="seekBy" data-val="80" style="height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#fff;font-size:12.5px;cursor:pointer">跳片头</button>' +
          '<button type="button" data-act="fs" style="height:40px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#fff;font-size:12.5px;cursor:pointer">全屏</button>' +
        '</div>' +
        '<div style="padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09);display:flex;align-items:center;gap:10px">' +
          '<span style="font-size:12px;color:#9aa5b8;white-space:nowrap">音量</span>' +
          '<input id="cvrc-vol" type="range" min="0" max="100" value="80" style="flex:1;accent-color:#ffffff" />' +
          '<div style="display:flex;gap:4px">' +
            '<button type="button" data-act="rate" data-val="1" style="height:28px;padding:0 8px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;font-size:11.5px;cursor:pointer">1×</button>' +
            '<button type="button" data-act="rate" data-val="1.5" style="height:28px;padding:0 8px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;font-size:11.5px;cursor:pointer">1.5×</button>' +
            '<button type="button" data-act="rate" data-val="2" style="height:28px;padding:0 8px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;font-size:11.5px;cursor:pointer">2×</button>' +
          '</div>' +
        '</div>' +
        '<div style="padding:14px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.09)">' +
          '<div style="font-size:12.5px;font-weight:650;margin-bottom:8px">手机打字搜片 · 直接推送到大屏</div>' +
          '<div style="display:flex;gap:8px">' +
            '<input id="cvrc-q" placeholder="输入片名，如 沙丘" style="flex:1;min-width:0;height:38px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#fff;font-size:13px" />' +
            '<button type="button" id="cvrc-sendq" style="height:38px;padding:0 16px;border-radius:10px;border:0;background:#fff;color:#07090f;font-size:13px;font-weight:700;cursor:pointer">推大屏</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(root);
    ctrlRoot = root;

    var curDur = 0;
    function sendCmd(action, value) {
      if (ctrlWs && ctrlWs.readyState === 1) {
        try { ctrlWs.send(JSON.stringify({ type: 'r-cmd', action: action, value: value })); } catch (_) {}
      }
    }

    root.querySelector('#cvrc-exit').addEventListener('click', function () {
      unmountController();
      location.hash = '#/';
    });
    root.querySelectorAll('[data-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        sendCmd(b.getAttribute('data-act'), b.getAttribute('data-val'));
      });
    });
    root.querySelector('#cvrc-seek').addEventListener('change', function (e) {
      if (curDur > 0) sendCmd('seek', (Number(e.target.value) / 100) * curDur);
    });
    root.querySelector('#cvrc-vol').addEventListener('input', function (e) {
      sendCmd('volume', Number(e.target.value) / 100);
    });
    var pushSearch = function () {
      var q = (root.querySelector('#cvrc-q').value || '').trim();
      if (q) sendCmd('search', q);
    };
    root.querySelector('#cvrc-sendq').addEventListener('click', pushSearch);
    root.querySelector('#cvrc-q').addEventListener('keydown', function (e) { if (e.key === 'Enter') pushSearch(); });

    function openWs(baseIdx) {
      var bases = wsBases();
      var ws = new WebSocket(bases[baseIdx] + '/remote/' + encodeURIComponent(code) + '/ws');
      ctrlWs = ws;
      ws.onopen = function () {
        var el = root.querySelector('#cvrc-conn');
        if (el) { el.style.color = '#8ee6b0'; el.textContent = '已连接到大屏 · 遥控就绪'; }
        try { ws.send(JSON.stringify({ type: 'r-req-state' })); } catch (_) {}
      };
      ws.onmessage = function (ev) {
        var d;
        try { d = JSON.parse(ev.data); } catch (_) { return; }
        if (d.type === 'r-state' && d.state) {
          var s = d.state;
          curDur = Number(s.duration) || 0;
          var tEl = root.querySelector('#cvrc-title');
          var mEl = root.querySelector('#cvrc-meta');
          var pBtn = root.querySelector('#cvrc-play');
          var sk = root.querySelector('#cvrc-seek');
          if (tEl) tEl.textContent = s.title || '幕境 LUMIÈRE';
          if (mEl) mEl.textContent = [s.epName, s.qualityLabel, fmtSec(s.currentTime) + ' / ' + fmtSec(curDur)].filter(Boolean).join(' · ');
          if (pBtn) pBtn.textContent = s.playing ? '暂停' : '播放';
          if (sk && curDur > 0) sk.value = String(Math.round((s.currentTime / curDur) * 100));
        }
      };
      ws.onerror = function () {
        if (baseIdx + 1 < bases.length) openWs(baseIdx + 1);
      };
    }
    openWs(0);
  }

  function checkRoute() {
    var m = (location.hash || '').match(/^#\/remote\/([A-Za-z0-9]{6})(?:\/|\?|$)/);
    if (m) mountController(m[1].toUpperCase());
    else if (ctrlRoot) unmountController();
  }

  if (typeof document !== 'undefined') {
    var boot = function () {
      checkRoute();
      window.addEventListener('cv:route', checkRoute);
      window.addEventListener('hashchange', checkRoute);
    };
    if (document.body) boot();
    else document.addEventListener('DOMContentLoaded', boot, { once: true });
  }

  window.__cvRemote = {
    encodeQrMatrix: encodeQrMatrix,
    qrSvg: qrSvg,
    openReceiverModal: openReceiverModal
  };
})();
