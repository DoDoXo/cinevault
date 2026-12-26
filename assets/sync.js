/* 幕境 LUMIÈRE · 跨端同步 + Web Push 通知
 * - 同步：同一个「同步码」（6–12 位字母数字）在多台设备间合并收藏 / 追剧 / 观看进度；
 *   逐条 LWW（按本地变更时间戳 + 删除墓碑），隐私空间条目（private）不参与同步。
 * - 通知：订阅 Web Push（VAPID），同一同步码的其他设备收到「一起看」邀请通知。
 * - 入口：设置页「云端同步与通知」卡片；Worker 接口挂在同源 /watch-api/* 下。 */
(function () {
  'use strict';
  if (window.__cvSyncInit) return;
  window.__cvSyncInit = true;

  var API = '/watch-api';
  var KEY_CODE = 'cv.sync.code';
  var KEY_TS = 'cv.sync.ts.v1';
  var KEY_TOMB = 'cv.sync.tomb.v1';
  var KEY_DEV = 'cv.sync.device.v1';
  var KEY_FAV = 'cv.favorites';
  var KEY_HIST = 'cv.history';
  var KEY_HIDDEN = 'cv.hiddenVods.v1';
  var KEY_MARKS = 'cv.bookmarks.v1';

  var UA = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(UA) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function safeParse(raw, dft) {
    try { var v = JSON.parse(raw); return v == null ? dft : v; } catch (_) { return dft; }
  }
  function nonPrivate(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.filter(function (x) { return x && x.key && !x.private; });
  }
  function mapOf(arr) {
    var m = {};
    nonPrivate(arr).forEach(function (x) { m[x.key] = x; });
    return m;
  }
  function readArr(key) { return nonPrivate(safeParse(localStorage.getItem(key), [])); }
  function randDevice() {
    var id = 'd' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    try { localStorage.setItem(KEY_DEV, id); } catch (_) {}
    return id;
  }

  var deviceId = '';
  try { deviceId = localStorage.getItem(KEY_DEV) || randDevice(); } catch (_) { deviceId = randDevice(); }

  var code = '';
  try { code = String(localStorage.getItem(KEY_CODE) || '').trim().toUpperCase(); } catch (_) {}
  var ts = safeParse(localStorage.getItem(KEY_TS), { fav: {}, hist: {}, hidden: {}, marks: {} });
  var tomb = safeParse(localStorage.getItem(KEY_TOMB), { fav: {}, hist: {}, hidden: {}, marks: {} });
  if (!ts || typeof ts !== 'object') ts = { fav: {}, hist: {}, hidden: {}, marks: {} };
  if (!ts.fav) ts.fav = {};
  if (!ts.hist) ts.hist = {};
  if (!ts.hidden) ts.hidden = {};
  if (!ts.marks) ts.marks = {};
  if (!tomb || typeof tomb !== 'object') tomb = { fav: {}, hist: {}, hidden: {}, marks: {} };
  if (!tomb.fav) tomb.fav = {};
  if (!tomb.hist) tomb.hist = {};
  if (!tomb.hidden) tomb.hidden = {};
  if (!tomb.marks) tomb.marks = {};

  var known = {
    fav: mapOf(safeParse(localStorage.getItem(KEY_FAV), [])),
    hist: mapOf(safeParse(localStorage.getItem(KEY_HIST), [])),
    hidden: mapOf(safeParse(localStorage.getItem(KEY_HIDDEN), [])),
    marks: mapOf(safeParse(localStorage.getItem(KEY_MARKS), []))
  };
  // 首次初始化：用条目自带时间戳填充 ts，避免旧条目压过新变更
  (function initTs() {
    ['fav', 'hist', 'hidden', 'marks'].forEach(function (kind) {
      Object.keys(known[kind]).forEach(function (k) {
        if (!ts[kind][k]) {
          var it = known[kind][k];
          ts[kind][k] = kind === 'fav' ? (Number(it.addedAt) || 0) : (Number(it.updatedAt) || 0);
        }
      });
    });
  })();

  var status = { kind: 'idle', text: code ? '已开启同步 · 等待同步' : '未开启同步' };
  var pushing = false;
  var pushTimer = null;
  var pendingDirty = false;
  var remotePending = null;
  var lastSyncAt = 0;
  var applyingRemote = false;
  var pushUiState = 'unknown';
  var draftCode = code;

  function persistMeta() {
    try {
      localStorage.setItem(KEY_TS, JSON.stringify(ts));
      localStorage.setItem(KEY_TOMB, JSON.stringify(tomb));
    } catch (_) {}
  }

  function setStatus(kind, text) {
    status.kind = kind;
    status.text = text;
    renderStatus();
  }
  function timeStr(t) {
    var d = new Date(t);
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* ---------------- 变更捕获 ---------------- */
  function kindOfKey(key) {
    if (key === KEY_FAV) return 'fav';
    if (key === KEY_HIST) return 'hist';
    if (key === KEY_HIDDEN) return 'hidden';
    if (key === KEY_MARKS) return 'marks';
    return '';
  }
  function onLocalWrite(key, raw) {
    if (applyingRemote) return;
    var kind = kindOfKey(key);
    if (!kind) return;
    var arr = nonPrivate(safeParse(raw, []));
    var next = {};
    var now = Date.now();
    var changed = false;
    arr.forEach(function (it) {
      next[it.key] = it;
      var prev = known[kind][it.key];
      if (!prev || JSON.stringify(prev) !== JSON.stringify(it)) {
        ts[kind][it.key] = now;
        delete tomb[kind][it.key];
        changed = true;
      }
    });
    Object.keys(known[kind]).forEach(function (k) {
      if (!next[k]) {
        tomb[kind][k] = now;
        delete ts[kind][k];
        changed = true;
      }
    });
    known[kind] = next;
    if (!changed) return;
    persistMeta();
    if (!code) return;
    if (pushing) pendingDirty = true;
    setStatus('dirty', '有改动，稍后自动同步…');
    schedulePush(6000);
  }

  var origSet = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    var r = origSet.apply(this, arguments);
    try {
      if (this === localStorage && kindOfKey(k)) onLocalWrite(k, v);
    } catch (_) {}
    return r;
  };

  function schedulePush(delay) {
    if (!code) return;
    if (pushTimer) return;
    pushTimer = setTimeout(function () {
      pushTimer = null;
      void doSync();
    }, typeof delay === 'number' ? delay : 6000);
  }

  /* ---------------- 同步核心 ---------------- */
  function buildPayload() {
    return {
      favorites: readArr(KEY_FAV),
      history: readArr(KEY_HIST),
      hiddenVods: readArr(KEY_HIDDEN),
      bookmarks: readArr(KEY_MARKS),
      favTs: ts.fav,
      histTs: ts.hist,
      hiddenTs: ts.hidden,
      marksTs: ts.marks,
      favTomb: tomb.fav,
      histTomb: tomb.hist,
      hiddenTomb: tomb.hidden,
      marksTomb: tomb.marks
    };
  }

  function normKey(arr) {
    return arr
      .slice()
      .sort(function (a, b) { return String(a.key) < String(b.key) ? -1 : 1; })
      .map(function (x) {
        var c = {};
        Object.keys(x).sort().forEach(function (k) { c[k] = x[k]; });
        return JSON.stringify(c);
      })
      .join('\n');
  }

  function isSafeToReload() {
    try {
      if (location.hash.indexOf('#/play/') === 0) {
        var v = document.querySelector('.player video');
        if (v && v.currentTime > 1 && !v.ended) return false;
      }
    } catch (_) {}
    return true;
  }

  function applyRemote(doc) {
    if (!doc) return;
    var curFav = readArr(KEY_FAV);
    var curHist = readArr(KEY_HIST);
    var curHid = readArr(KEY_HIDDEN);
    var curMk = readArr(KEY_MARKS);
    var remoteFav = nonPrivate(doc.favorites);
    var remoteHist = nonPrivate(doc.history);
    var remoteHid = Array.isArray(doc.hiddenVods) ? nonPrivate(doc.hiddenVods) : curHid;
    var remoteMk = Array.isArray(doc.bookmarks) ? nonPrivate(doc.bookmarks) : curMk;
    var same = normKey(curFav) === normKey(remoteFav) && normKey(curHist) === normKey(remoteHist) &&
      normKey(curHid) === normKey(remoteHid) && normKey(curMk) === normKey(remoteMk);
    if (!pendingDirty && !pushing) {
      ts = { fav: doc.favTs || {}, hist: doc.histTs || {}, hidden: doc.hiddenTs || ts.hidden || {}, marks: doc.marksTs || ts.marks || {} };
      tomb = { fav: doc.favTomb || {}, hist: doc.histTomb || {}, hidden: doc.hiddenTomb || tomb.hidden || {}, marks: doc.marksTomb || tomb.marks || {} };
      persistMeta();
    }
    if (same) {
      lastSyncAt = Date.now();
      setStatus('ok', '已同步 · ' + timeStr(lastSyncAt));
      return;
    }
    var mergedFav = null;
    var mergedHist = null;
    applyingRemote = true;
    try {
      var privFav = safeParse(localStorage.getItem(KEY_FAV), []).filter(function (x) { return x && x.private; });
      var privHist = safeParse(localStorage.getItem(KEY_HIST), []).filter(function (x) { return x && x.private; });
      mergedFav = remoteFav.concat(privFav);
      mergedHist = remoteHist.concat(privHist);
      origSet.call(localStorage, KEY_FAV, JSON.stringify(mergedFav));
      origSet.call(localStorage, KEY_HIST, JSON.stringify(mergedHist));
      origSet.call(localStorage, KEY_HIDDEN, JSON.stringify(remoteHid));
      origSet.call(localStorage, KEY_MARKS, JSON.stringify(remoteMk));
      known.fav = mapOf(remoteFav);
      known.hist = mapOf(remoteHist);
      known.hidden = mapOf(remoteHid);
      known.marks = mapOf(remoteMk);
    } finally {
      applyingRemote = false;
    }
    lastSyncAt = Date.now();
    try {
      window.dispatchEvent(new CustomEvent('cv:sync-updated', {
        detail: { favorites: mergedFav, history: mergedHist, hiddenVods: remoteHid, bookmarks: remoteMk, at: lastSyncAt }
      }));
      window.dispatchEvent(new CustomEvent('cv:hidden-updated', { detail: { items: remoteHid } }));
      window.dispatchEvent(new CustomEvent('cv:bookmarks-updated', { detail: { items: remoteMk } }));
    } catch (_) {}
    setStatus('ok', '已同步 · ' + timeStr(lastSyncAt));
  }

  function applyPendingIfSafe() {
    if (!remotePending) return;
    if (!isSafeToReload()) {
      setStatus('ok', '另一台设备有新改动 · 离开播放页后生效');
      return;
    }
    var doc = remotePending;
    remotePending = null;
    applyRemote(doc);
  }

  function applyMerged(doc) {
    if (!doc || typeof doc !== 'object') throw new Error('bad response');
    if (pendingDirty || pushing) { remotePending = doc; return; }
    var curFav = readArr(KEY_FAV);
    var curHist = readArr(KEY_HIST);
    var curHid = readArr(KEY_HIDDEN);
    var curMk = readArr(KEY_MARKS);
    var remoteFav = nonPrivate(doc.favorites);
    var remoteHist = nonPrivate(doc.history);
    var remoteHid = Array.isArray(doc.hiddenVods) ? nonPrivate(doc.hiddenVods) : curHid;
    var remoteMk = Array.isArray(doc.bookmarks) ? nonPrivate(doc.bookmarks) : curMk;
    var same = normKey(curFav) === normKey(remoteFav) && normKey(curHist) === normKey(remoteHist) &&
      normKey(curHid) === normKey(remoteHid) && normKey(curMk) === normKey(remoteMk);
    if (same) {
      ts = { fav: doc.favTs || {}, hist: doc.histTs || {}, hidden: doc.hiddenTs || ts.hidden || {}, marks: doc.marksTs || ts.marks || {} };
      tomb = { fav: doc.favTomb || {}, hist: doc.histTomb || {}, hidden: doc.hiddenTomb || tomb.hidden || {}, marks: doc.marksTomb || tomb.marks || {} };
      persistMeta();
      lastSyncAt = Date.now();
      setStatus('ok', '已同步 · ' + timeStr(lastSyncAt));
      return;
    }
    if (!isSafeToReload()) {
      remotePending = doc;
      setStatus('ok', '另一台设备有新改动 · 离开播放页后生效');
      return;
    }
    remotePending = doc;
    applyPendingIfSafe();
  }

  function doSync(manual) {
    if (!code) {
      if (manual) setStatus('err', '请先填写并保存同步码');
      return Promise.resolve();
    }
    if (pushing) {
      pendingDirty = true;
      if (manual) renderStatus();
      return Promise.resolve();
    }
    pushing = true;
    pendingDirty = false;
    setStatus('syncing', '同步中…');
    var payload = buildPayload();
    var ctrl = null;
    var timer = null;
    try { ctrl = new AbortController(); timer = setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, 9000); } catch (_) {}
    return fetch(API + '/sync/' + encodeURIComponent(code), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (doc) {
        pushing = false;
        if (pendingDirty) {
          remotePending = doc;
          pendingDirty = false;
          schedulePush(5000);
          return;
        }
        applyMerged(doc);
      })
      .catch(function (e) {
        pushing = false;
        if (timer) clearTimeout(timer);
        setStatus('err', '同步失败：' + ((e && e.message) || '网络不可用'));
      });
  }

  function flushOnHide() {
    if (!code) return;
    try {
      var body = JSON.stringify(buildPayload());
      fetch(API + '/sync/' + encodeURIComponent(code), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: body,
        keepalive: true
      }).catch(function () {});
    } catch (_) {}
  }

  /* ---------------- Web Push ---------------- */
  function b64uToU8(s) {
    var str = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
    var pad = str + '='.repeat((4 - (str.length % 4)) % 4);
    var bin = atob(pad);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function pushSupported() {
    return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  function getReg() {
    return new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () {
        if (!done) { done = true; reject(new Error('Service Worker 未就绪')); }
      }, 6000);
      navigator.serviceWorker.ready.then(function (reg) {
        if (!done) { done = true; clearTimeout(t); resolve(reg); }
      }, function (e) {
        if (!done) { done = true; clearTimeout(t); reject(e); }
      });
    });
  }

  function refreshPushState() {
    if (!pushSupported()) {
      pushUiState = 'unsupported';
      renderStatus();
      return Promise.resolve(pushUiState);
    }
    return getReg()
      .then(function (reg) { return reg.pushManager.getSubscription(); })
      .then(function (sub) {
        pushUiState = sub ? 'on' : (Notification.permission === 'denied' ? 'denied' : 'off');
        renderStatus();
        return pushUiState;
      })
      .catch(function () {
        pushUiState = 'off';
        renderStatus();
        return pushUiState;
      });
  }

  function enablePush() {
    if (!code) { setStatus('err', '请先保存同步码，再开启通知'); return Promise.resolve(); }
    if (!pushSupported()) { setStatus('err', '当前浏览器不支持系统通知'); return Promise.resolve(); }
    if (isIOS && !((window.navigator.standalone === true) || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches))) {
      setStatus('err', 'iOS 请先「添加到主屏幕」，再从主屏图标打开并开启通知');
      return Promise.resolve();
    }
    setStatus('syncing', '正在开启通知…');
    return Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') throw new Error('通知权限未授予');
      return getReg();
    }).then(function (reg) {
      return fetch(API + '/push/key').then(function (r) {
        if (!r.ok) throw new Error('推送服务未就绪（' + r.status + '）');
        return r.json();
      }).then(function (j) {
        if (!j.publicKey) throw new Error('推送公钥缺失');
        return reg.pushManager.getSubscription().then(function (sub) {
          if (sub) return sub;
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToU8(j.publicKey) });
        });
      });
    }).then(function (sub) {
      return fetch(API + '/push/subscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: code, deviceId: deviceId, subscription: sub.toJSON() })
      }).then(function (r) {
        if (!r.ok) throw new Error('订阅失败（' + r.status + '）');
        return r.json();
      }).then(function () {
        pushUiState = 'on';
        setStatus('ok', '通知已开启 · 同一同步码的设备会收到一起看邀请');
      });
    }).catch(function (e) {
      pushUiState = 'off';
      var msg = String((e && e.message) || '开启通知失败');
      if (/permission|denied|notallowed/i.test(msg)) msg = '通知权限未授予，请在浏览器/系统设置里允许通知';
      else if (/push service|registration failed|abort/i.test(msg)) msg = '系统推送服务不可用（安卓需 Google 服务 + Chrome/Edge；iOS 需 16.4+ 且添加到主屏幕）';
      setStatus('err', msg.slice(0, 80));
    }).then(refreshPushState);
  }

  function disablePush() {
    setStatus('syncing', '正在关闭通知…');
    return refreshPushState().then(function () {
      return getReg();
    }).then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
      if (!sub) return null;
      return fetch(API + '/push/unsubscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: code, endpoint: sub.endpoint })
      }).catch(function () {}).then(function () { return sub.unsubscribe(); });
    }).then(function () {
      setStatus('ok', '通知已关闭');
    }).catch(function (e) {
      setStatus('err', '关闭通知失败：' + ((e && e.message) || '未知错误'));
    }).then(refreshPushState);
  }

  window.__cvNotifyWatchRoom = function (roomCode) {
    if (!code || !roomCode) return;
    try {
      fetch(API + '/push/notify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code: code,
          exclude: deviceId,
          title: '幕境 LUMIÈRE · 一起看邀请',
          body: '朋友邀请你一起看，房间号 ' + roomCode + '，点开即可加入',
          url: location.origin + '/?watch=' + encodeURIComponent(roomCode) + (location.hash && location.hash !== '#' ? location.hash : '#/'),
          tag: 'cv-watch-invite'
        })
      }).catch(function () {});
    } catch (_) {}
  };

  /* ---------------- 设置页卡片 ---------------- */
  var ui = {};
  function renderStatus() {
    if (!ui.status || !document.documentElement.contains(ui.status)) return;
    ui.status.textContent = status.text;
    ui.status.style.color = status.kind === 'syncing' ? '#e8edf7'
      : status.kind === 'err' ? '#ff9c9c'
      : status.kind === 'ok' ? '#8ee6b0' : '';
    if (ui.badge) {
      ui.badge.textContent = code ? ('同步码 ' + code) : '未开启';
      ui.badge.style.color = code ? '#8ee6b0' : '';
    }
    if (ui.pushBtn) {
      if (pushUiState === 'on') ui.pushBtn.textContent = '关闭通知';
      else if (pushUiState === 'denied') ui.pushBtn.textContent = '权限被拒';
      else if (pushUiState === 'unsupported') ui.pushBtn.textContent = '不支持';
      else ui.pushBtn.textContent = '开启通知';
    }
    if (ui.pushTxt) {
      if (pushUiState === 'on') ui.pushTxt.textContent = '已开启：同一同步码的其他设备会收到一起看邀请通知';
      else if (pushUiState === 'denied') ui.pushTxt.textContent = '通知权限已被浏览器拒绝，请在系统/浏览器设置里允许通知';
      else if (pushUiState === 'unsupported') ui.pushTxt.textContent = '当前环境不支持 Web Push（iOS 需 16.4+ 且添加到主屏幕）';
      else ui.pushTxt.textContent = '开启后，同一同步码的其他设备会收到「一起看」邀请的系统通知';
    }
  }

  function bindCard(root) {
    ui = {
      code: root.querySelector('#cvs-code'),
      save: root.querySelector('#cvs-save'),
      now: root.querySelector('#cvs-now'),
      pushBtn: root.querySelector('#cvs-push'),
      pushTxt: root.querySelector('#cvs-pushtxt'),
      status: root.querySelector('#cvs-status'),
      badge: root.querySelector('#cvs-badge')
    };
    if (ui.code) ui.code.value = draftCode;
    if (ui.save) {
      ui.save.addEventListener('click', function () {
        var v = String((ui.code && ui.code.value) || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
        if (ui.code) ui.code.value = v;
        draftCode = v;
        if (v.length < 6) {
          setStatus('err', '同步码至少 6 位字母数字');
          return;
        }
        code = v;
        try { localStorage.setItem(KEY_CODE, code); } catch (_) {}
        setStatus('syncing', '同步码已保存，正在同步…');
        void doSync(true);
      });
    }
    if (ui.now) {
      ui.now.addEventListener('click', function () { void doSync(true); });
    }
    if (ui.pushBtn) {
      ui.pushBtn.addEventListener('click', function () {
        if (pushUiState === 'on') void disablePush();
        else if (pushUiState === 'denied' || pushUiState === 'unsupported') setStatus('err', pushUiState === 'denied' ? '请先在浏览器/系统设置中允许通知' : '当前环境不支持系统通知');
        else void enablePush();
      });
    }
    renderStatus();
    void refreshPushState();
  }

  function injectSettings() {
    try {
      if (location.hash.indexOf('#/settings') !== 0) return;
      var exist = document.getElementById('cvs-group');
      if (exist && document.documentElement.contains(exist)) {
        if (!ui.status || !document.documentElement.contains(ui.status)) {
          var r0 = exist.querySelector('#cvs-code');
          ui = {
            code: r0, save: exist.querySelector('#cvs-save'), now: exist.querySelector('#cvs-now'),
            pushBtn: exist.querySelector('#cvs-push'), pushTxt: exist.querySelector('#cvs-pushtxt'),
            status: exist.querySelector('#cvs-status'), badge: exist.querySelector('#cvs-badge')
          };
          renderStatus();
        }
        return;
      }
      var titles = document.querySelectorAll('.g-title');
      var anchor = null;
      for (var i = 0; i < titles.length; i++) {
        if ((titles[i].textContent || '').indexOf('数据与备份') >= 0) { anchor = titles[i]; break; }
      }
      if (!anchor) return;
      var group = anchor.parentElement;
      if (!group || !group.parentElement) return;
      var wrap = document.createElement('div');
      wrap.className = 'settings-group';
      wrap.id = 'cvs-group';
      wrap.innerHTML =
        '<div class="g-title"><span>云端同步与通知</span><span class="faint" id="cvs-badge" style="font-weight:500;letter-spacing:0">未开启</span></div>' +
        '<div class="glass-panel settings-card">' +
          '<div class="set-row" style="flex-direction:column;align-items:stretch;gap:9px">' +
            '<div class="lbl"><b>跨端同步</b><span>两台设备填同一个 6–12 位字母数字同步码，收藏、追剧与观看进度自动合并同步（隐私空间条目不同步）</span></div>' +
            '<div style="display:flex;gap:8px;align-items:center">' +
              '<input class="input" id="cvs-code" maxlength="12" placeholder="输入同步码，如 MYROOM88" autocomplete="off" autocapitalize="characters" spellcheck="false" style="flex:1;min-width:0" />' +
              '<button type="button" class="btn btn-primary btn-sm" id="cvs-save">保存</button>' +
            '</div>' +
          '</div>' +
          '<div class="set-row">' +
            '<div class="lbl"><b>一起看邀请通知</b><span id="cvs-pushtxt">开启后，同一同步码的其他设备会收到「一起看」邀请的系统通知</span></div>' +
            '<button type="button" class="btn btn-ghost btn-sm" id="cvs-push">开启通知</button>' +
          '</div>' +
          '<div class="set-row">' +
            '<div class="lbl"><b>同步状态</b><span id="cvs-status">未开启同步</span></div>' +
            '<button type="button" class="btn btn-ghost btn-sm" id="cvs-now">立即同步</button>' +
          '</div>' +
        '</div>';
      group.parentElement.insertBefore(wrap, group.nextSibling);
      bindCard(wrap);
    } catch (_) {}
  }

  var injectTimer = null;
  var moActive = false;
  function stopSettingsMo() {
    if (moActive) { try { mo.disconnect(); moActive = false; } catch (_) {} }
  }
  function scheduleInject() {
    if (location.hash.indexOf('#/settings') !== 0) { stopSettingsMo(); return; }
    if (injectTimer) return;
    injectTimer = setTimeout(function () {
      injectTimer = null;
      injectSettings();
      if (document.getElementById('cvs-group')) stopSettingsMo();
    }, 120);
  }
  var mo = new MutationObserver(function () { scheduleInject(); });
  function syncSettingsObserver() {
    if (location.hash.indexOf('#/settings') === 0) {
      injectSettings();
      if (!document.getElementById('cvs-group') && !moActive && document.body) {
        try { mo.observe(document.body, { childList: true, subtree: true }); moActive = true; } catch (_) {}
      }
    } else {
      stopSettingsMo();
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
    syncSettingsObserver();
    window.addEventListener('cv:route', function () {
      draftCode = code;
      syncSettingsObserver();
      setTimeout(syncSettingsObserver, 180);
      setTimeout(syncSettingsObserver, 480);
      applyPendingIfSafe();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) flushOnHide();
      else { syncSettingsObserver(); if (code && status.kind !== 'err') { if (!pushing) void doSync(false); } applyPendingIfSafe(); }
    });
    window.addEventListener('pagehide', flushOnHide);
    window.addEventListener('online', function () { if (code) void doSync(false); });
    try {
      var v = document.querySelector('.player video');
      document.addEventListener('pause', function (e) {
        if (e.target && e.target.tagName === 'VIDEO') setTimeout(applyPendingIfSafe, 800);
      }, true);
    } catch (_) {}
    // 启动拉取：稍等主程序完成首屏渲染，避免抢写 localStorage
    if (code) {
      setTimeout(function () { void doSync(false); }, 1800);
      setInterval(function () {
        if (!document.hidden && code && !pushing) void doSync(false);
      }, 60000);
    }
    scheduleInject();
  }
  if (document.body) boot();
  else document.addEventListener('DOMContentLoaded', boot, { once: true });

  // 调试/测试钩子
  window.__cvSync = {
    status: function () { return { code: code, kind: status.kind, text: status.text, pushing: pushing, pending: !!remotePending, push: pushUiState }; },
    sync: function () { return doSync(true); },
    enablePush: enablePush,
    disablePush: disablePush,
    deviceId: function () { return deviceId; }
  };
})();