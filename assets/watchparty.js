/* 幕境 LUMIÈRE ·「一起看」放映厅（网页 / PWA / Android WebView 通用独立模块）
 * 房间服务：Cloudflare Worker + Durable Object（watch-party/worker.js）
 * 能力：2 人同步观影（房主控场）/ 文字聊天 / WebRTC 点对点语音
 */
(() => {
  // 房间服务地址：优先同源 /watch-api（走主站 yingxia.cc.cd，国内可直连），连不上再回退 workers.dev
  const WS_BASES = (() => {
    const list = [];
    try {
      if (/^https?:$/.test(location.protocol)) {
        const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
        list.push(`${proto}//${location.host}/watch-api`);
      }
    } catch (_) {}
    list.push('wss://yingxia.cc.cd/watch-api');
    list.push('wss://cinevault-watch.lidodoxoxo.workers.dev');
    return list.filter((v, i) => v && list.indexOf(v) === i);
  })();
  const ICE_SERVERS = [
    { urls: 'stun:stun.cloudflare.com:3478' },
    { urls: 'stun:stun.l.google.com:19302' },
  ];
  const CODE_RE = /^[A-Z0-9]{6}$/;
  const CHAT_MAX = 120;

  const S = {
    code: '',
    role: '', // host | guest
    ws: null,
    wsBaseIdx: 0,
    connected: false,
    peerOnline: false,
    roomFull: false,
    closingByUser: false,
    retries: 0,
    retryTimer: null,
    panelOpen: false,
    micOn: false,
    muted: false,
    localStream: null,
    pc: null,
    audioEl: null,
    pendingIce: [],
    lastSync: null,
    syncTimer: null,
    applyTimer: null,
    hostHooked: false,
    invited: '',
  };

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const findVideo = () => document.querySelector('video');

  /* ---------------- 样式 ---------------- */
  const STYLE = `
  #wp-fab{position:fixed;right:14px;bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:9990;display:flex;align-items:center;gap:6px;
    padding:9px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.14);
    background:rgba(18,20,28,.72);-webkit-backdrop-filter:blur(18px) saturate(1.5);backdrop-filter:blur(18px) saturate(1.5);
    color:#f3f5fa;font:600 13px/1 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;letter-spacing:.02em;
    box-shadow:0 8px 24px rgba(0,0,0,.42);cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent;transition:transform .16s ease,background .16s ease}
  #wp-fab:active{transform:scale(.94);background:rgba(32,36,48,.86)}
  #wp-fab .wp-dot{width:7px;height:7px;border-radius:50%;background:#3ddc84;box-shadow:0 0 8px #3ddc84;display:none}
  #wp-fab.wp-in .wp-dot{display:block}
  #wp-panel{position:fixed;right:12px;left:auto;bottom:calc(140px + env(safe-area-inset-bottom,0px));width:min(360px,calc(100vw - 24px));max-height:min(70vh,560px);
    z-index:9995;display:none;flex-direction:column;overflow:hidden;border-radius:22px;border:1px solid rgba(255,255,255,.14);
    background:rgba(14,16,24,.9);-webkit-backdrop-filter:blur(24px) saturate(1.5);backdrop-filter:blur(24px) saturate(1.5);
    box-shadow:0 18px 48px rgba(0,0,0,.55);color:#eef1f7;font:14px/1.45 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif}
  #wp-panel.wp-open{display:flex}
  .wp-head{display:flex;align-items:center;justify-content:space-between;padding:12px 14px 10px;border-bottom:1px solid rgba(255,255,255,.08)}
  .wp-title{font-weight:700;font-size:14px;letter-spacing:.03em}
  .wp-x{width:30px;height:30px;border-radius:50%;border:none;background:rgba(255,255,255,.08);color:#cfd4de;font-size:14px;cursor:pointer}
  .wp-body{padding:12px 14px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:10px}
  .wp-hint{font-size:12px;color:#8d95a5;line-height:1.5}
  .wp-btn{border:none;border-radius:12px;padding:10px 12px;font:600 13px/1.2 inherit;cursor:pointer;color:#fff;background:rgba(255,255,255,.1);letter-spacing:.02em}
  .wp-btn:active{transform:scale(.97)}
  .wp-btn.wp-primary{background:#f4f6fb;color:#0b0d13}
  .wp-btn.wp-ghost{background:rgba(255,255,255,.06);color:#c8cedb}
  .wp-btn[disabled]{opacity:.45;pointer-events:none}
  .wp-row{display:flex;gap:8px;align-items:center}
  .wp-input{flex:1;min-width:0;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#fff;
    padding:10px 12px;font:14px/1.2 inherit;outline:none}
  .wp-input.wp-code{text-transform:uppercase;letter-spacing:.22em;font-weight:700;text-align:center}
  .wp-code-big{font:700 24px/1 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;letter-spacing:.3em;text-align:center;
    padding:12px 0 4px;color:#fff;text-shadow:0 0 18px rgba(160,200,255,.35)}
  .wp-status{font-size:12px;color:#9aa3b3;text-align:center}
  .wp-status.wp-on{color:#6ee7a0}
  .wp-chat{display:flex;flex-direction:column;gap:6px;min-height:70px;max-height:170px;overflow-y:auto;padding:8px;border-radius:12px;
    background:rgba(255,255,255,.045)}
  .wp-msg{max-width:82%;padding:6px 10px;border-radius:12px;font-size:13px;line-height:1.4;word-break:break-word}
  .wp-msg.wp-peer{align-self:flex-start;background:rgba(255,255,255,.1);color:#eef1f7}
  .wp-msg.wp-me{align-self:flex-end;background:#e9edf5;color:#0c0e14}
  .wp-msg.wp-sys{align-self:center;background:none;color:#7c8494;font-size:11px;padding:2px 0;max-width:100%}
  .wp-toast{position:fixed;left:50%;bottom:calc(150px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:9999;
    padding:9px 16px;border-radius:999px;background:rgba(20,22,30,.92);border:1px solid rgba(255,255,255,.12);
    color:#fff;font:13px/1.3 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;pointer-events:none;opacity:0;transition:opacity .2s ease}
  .wp-toast.wp-show{opacity:1}
  #wp-tap{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9999;padding:12px 20px;border-radius:999px;
    border:none;background:#f4f6fb;color:#0b0d13;font:700 14px/1.2 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;
    box-shadow:0 12px 36px rgba(0,0,0,.6);cursor:pointer;display:none}
  #wp-tap.wp-show{display:block}
  `.trim();

  /* ---------------- Toast ---------------- */
  let toastNode = null;
  let toastTimer = null;
  function toast(text) {
    if (!toastNode) {
      toastNode = el('div', 'wp-toast');
      document.body.appendChild(toastNode);
    }
    toastNode.textContent = text;
    toastNode.classList.add('wp-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastNode.classList.remove('wp-show'), 2200);
  }

  /* ---------------- 房间码 ---------------- */
  function genCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const buf = new Uint8Array(6);
    (crypto.getRandomValues ? crypto : { getRandomValues: (a) => a.map(() => Math.floor(Math.random() * 256)) }).getRandomValues(buf);
    return Array.from(buf, (b) => chars[b % chars.length]).join('');
  }
  function inviteLink(code) {
    const base = `${location.origin}${location.pathname}`;
    const hash = location.hash && location.hash !== '#' ? location.hash : '#/';
    return `${base}?watch=${code}${hash}`;
  }

  /* ---------------- DOM ---------------- */
  let fab, panel, head, body, toastEl, tapBtn;
  function buildUI() {
    const style = el('style');
    style.id = 'wp-style';
    style.textContent = STYLE;
    document.head.appendChild(style);

    fab = el('div');
    fab.id = 'wp-fab';
    fab.innerHTML = '<span class="wp-dot"></span><span>🎬 一起看</span>';
    fab.addEventListener('click', () => togglePanel(true));
    document.body.appendChild(fab);

    panel = el('div');
    panel.id = 'wp-panel';
    head = el('div', 'wp-head');
    head.appendChild(el('div', 'wp-title', '🎬 一起看 · 放映厅'));
    const x = el('button', 'wp-x', '✕');
    x.addEventListener('click', () => togglePanel(false));
    head.appendChild(x);
    body = el('div', 'wp-body');
    panel.appendChild(head);
    panel.appendChild(body);
    document.body.appendChild(panel);

    tapBtn = el('button', '', '▶ 点击继续同步播放');
    tapBtn.id = 'wp-tap';
    tapBtn.addEventListener('click', () => {
      const v = findVideo();
      if (v) v.play().catch(() => {});
      tapBtn.classList.remove('wp-show');
    });
    document.body.appendChild(tapBtn);

    // 手动点播放器后自行隐藏
    document.addEventListener('play', (e) => {
      if (e.target && e.target.tagName === 'VIDEO') tapBtn.classList.remove('wp-show');
    }, true);
  }

  function togglePanel(open) {
    S.panelOpen = open == null ? !S.panelOpen : open;
    panel.classList.toggle('wp-open', S.panelOpen);
    if (S.panelOpen) {
      if (!S.code) renderLobby();
      updateFab();
    }
  }
  function updateFab() {
    fab.classList.toggle('wp-in', !!S.code && S.connected);
    fab.querySelector('span:last-child').textContent = S.code ? (S.connected ? `🎬 放映厅 ${S.code}` : '🎬 连接中…') : '🎬 一起看';
  }

  /* ---------------- 大厅 ---------------- */
  function renderLobby() {
    body.innerHTML = '';
    body.appendChild(el('div', 'wp-hint', '两个人一起看同一部片子：房主创建放映厅，把房间码或邀请链接发给朋友，朋友加入后画面会自动同步，还能语音和打字聊天。'));

    const createBtn = el('button', 'wp-btn wp-primary', '＋ 创建放映厅（我当房主）');
    createBtn.addEventListener('click', () => {
      if (!CODE_RE.test(S.code)) {
        S.code = genCode();
        S.role = 'host';
        connect();
      }
    });
    body.appendChild(createBtn);

    const div = el('div', 'wp-hint', '—— 或输入朋友的房间码加入 ——');
    div.style.textAlign = 'center';
    body.appendChild(div);

    const row = el('div', 'wp-row');
    const input = el('input', 'wp-input wp-code');
    input.placeholder = '6 位房间码';
    input.maxLength = 6;
    input.autocapitalize = 'characters';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.value = S.invited || '';
    input.addEventListener('input', () => {
      input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') joinFromInput(input.value);
    });
    const joinBtn = el('button', 'wp-btn', '加入');
    joinBtn.addEventListener('click', () => joinFromInput(input.value));
    row.appendChild(input);
    row.appendChild(joinBtn);
    body.appendChild(row);

    if (S.invited) {
      const inviteHint = el('div', 'wp-hint', `收到放映厅邀请：${S.invited}，点「加入」即可进入。`);
      inviteHint.style.color = '#9ec5ff';
      body.appendChild(inviteHint);
    }
  }
  function joinFromInput(raw) {
    const code = String(raw || '').trim().toUpperCase();
    if (!CODE_RE.test(code)) {
      toast('房间码是 6 位字母数字');
      return;
    }
    S.code = code;
    S.role = 'guest';
    connect();
  }

  /* ---------------- 房间视图 ---------------- */
  let ui = {}; // 房间视图里的动态节点
  function renderRoom() {
    body.innerHTML = '';
    ui = {};

    const codeBig = el('div', 'wp-code-big', S.code);
    body.appendChild(codeBig);

    const status = el('div', 'wp-status', '连接中…');
    body.appendChild(status);
    ui.status = status;

    const btnRow = el('div', 'wp-row');
    const copyBtn = el('button', 'wp-btn wp-primary', '复制邀请链接');
    copyBtn.style.flex = '1';
    copyBtn.addEventListener('click', async () => {
      const link = inviteLink(S.code);
      try {
        await navigator.clipboard.writeText(link);
        toast('邀请链接已复制，发给朋友即可');
      } catch (_) {
        try {
          const ta = document.createElement('textarea');
          ta.value = link;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
          toast('邀请链接已复制，发给朋友即可');
        } catch (_) {
          toast('复制失败，请手动记下房间码：' + S.code);
        }
      }
    });
    const leaveBtn = el('button', 'wp-btn wp-ghost', '离开');
    leaveBtn.addEventListener('click', () => leaveRoom(true));
    btnRow.appendChild(copyBtn);
    btnRow.appendChild(leaveBtn);
    body.appendChild(btnRow);

    // 语音
    const micRow = el('div', 'wp-row');
    const micBtn = el('button', 'wp-btn', '🎙 开启语音');
    micBtn.style.flex = '1';
    micBtn.addEventListener('click', () => { void toggleMic(); });
    const voiceEndBtn = el('button', 'wp-btn wp-ghost', '断开语音');
    voiceEndBtn.style.display = 'none';
    voiceEndBtn.addEventListener('click', () => endVoice(true));
    micRow.appendChild(micBtn);
    micRow.appendChild(voiceEndBtn);
    body.appendChild(micRow);
    ui.micBtn = micBtn;
    ui.voiceEndBtn = voiceEndBtn;

    const voiceHint = el('div', 'wp-hint', '语音是点对点直连；第一次开启需要允许麦克风权限。');
    body.appendChild(voiceHint);

    // 聊天
    const chatBox = el('div', 'wp-chat');
    body.appendChild(chatBox);
    ui.chatBox = chatBox;

    const chatRow = el('div', 'wp-row');
    const chatInput = el('input', 'wp-input');
    chatInput.placeholder = '说点什么…';
    chatInput.maxLength = CHAT_MAX;
    chatInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });
    const sendBtn = el('button', 'wp-btn wp-primary', '发送');
    sendBtn.addEventListener('click', sendChat);
    chatRow.appendChild(chatInput);
    chatRow.appendChild(sendBtn);
    body.appendChild(chatRow);
    ui.chatInput = chatInput;

    function sendChat() {
      const text = (chatInput.value || '').trim().slice(0, CHAT_MAX);
      if (!text) return;
      chatInput.value = '';
      wsSend({ type: 'chat', text });
      addChat('me', text);
    }
    ui.sendChat = sendChat;

    if (!S.connected) addChat('sys', '正在连接放映厅…');
    else updateRoomStatus();
    updateFab();
  }

  function updateRoomStatus() {
    if (!ui.status) return;
    let text = '';
    if (!S.connected) text = '连接中…';
    else if (!S.role) text = '已连接，等待分配身份…';
    else if (S.role === 'host') text = S.peerOnline ? '朋友已加入 · 你是房主，播放进度由你控制' : '等待朋友加入…（把房间码 / 邀请链接发给对方）';
    else text = '已加入 · 跟随房主播放（房主控制播放/暂停/换集）';
    ui.status.textContent = text;
    ui.status.classList.toggle('wp-on', !!S.connected && (S.role === 'guest' || S.peerOnline));
    if (ui.micBtn) updateMicUi();
    updateFab();
  }

  function addChat(kind, text) {
    if (!ui.chatBox) return;
    const m = el('div', 'wp-msg ' + (kind === 'me' ? 'wp-me' : kind === 'peer' ? 'wp-peer' : 'wp-sys'));
    m.textContent = text;
    ui.chatBox.appendChild(m);
    ui.chatBox.scrollTop = ui.chatBox.scrollHeight;
  }

  /* ---------------- WebSocket ---------------- */
  function wsSend(obj) {
    try {
      if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(obj));
    } catch (_) {}
  }

  function connect() {
    S.closingByUser = false;
    S.roomFull = false;
    teardownSocket();
    clearTimeout(S.retryTimer);
    renderRoom();
    updateRoomStatus();
    let ws;
    const base = WS_BASES[S.wsBaseIdx % WS_BASES.length];
    try {
      ws = new WebSocket(`${base}/room/${S.code}/ws`);
    } catch (e) {
      toast('无法连接放映厅服务');
      S.connected = false;
      updateRoomStatus();
      return;
    }
    let opened = false;
    S.ws = ws;
    ws.onopen = () => {
      if (S.ws !== ws) return;
      opened = true;
      S.connected = true;
      S.retries = 0;
      updateRoomStatus();
    };
    ws.onmessage = (ev) => {
      if (S.ws !== ws) return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch (_) { return; }
      handleMessage(msg);
    };
    ws.onclose = (ev) => {
      if (S.ws !== ws) return;
      S.connected = false;
      S.peerOnline = false;
      endVoice(false);
      if (S.roomFull || ev.code === 4001) {
        toast('这个放映厅已经满员了（最多 2 人）');
        leaveLocal();
        return;
      }
      if (S.closingByUser) return;
      updateRoomStatus();
      // 自动重连（最多 5 次）；没连通过就立刻换下一条线路（同源 /watch-api ↔ workers.dev）
      if (S.retries < 5) {
        if (!opened && WS_BASES.length > 1) S.wsBaseIdx = (S.wsBaseIdx + 1) % WS_BASES.length;
        S.retries += 1;
        clearTimeout(S.retryTimer);
        S.retryTimer = setTimeout(() => { if (S.code && !S.closingByUser) connect(); }, opened ? 1500 * S.retries : 600);
      } else {
        toast('放映厅连接已断开');
      }
    };
    ws.onerror = () => {};
  }
  function teardownSocket() {
    if (S.ws) {
      const old = S.ws;
      S.ws = null;
      try { old.close(); } catch (_) {}
    }
  }

  function leaveLocal() {
    clearTimeout(S.retryTimer);
    S.code = '';
    S.role = '';
    S.wsBaseIdx = 0;
    S.connected = false;
    S.peerOnline = false;
    S.lastSync = null;
    endVoice(false);
    unhookHost();
    updateFab();
    if (S.panelOpen) renderLobby();
  }
  function leaveRoom() {
    S.closingByUser = true;
    teardownSocket();
    leaveLocal();
    toast('已离开放映厅');
  }

  /* ---------------- 消息处理 ---------------- */
  function handleMessage(msg) {
    switch (msg.type) {
      case 'sys':
        if (msg.event === 'welcome') {
          S.role = msg.slot === 1 ? 'host' : 'guest';
          updateRoomStatus();
          if (S.role === 'host') hookHost();
          if (S.role === 'host' && S.peerOnline) sendSync();
          break;
        }
        if (msg.event === 'full') { S.roomFull = true; break; }
        if (msg.event === 'peer-joined') {
          S.peerOnline = true;
          updateRoomStatus();
          addChat('sys', '对方已加入放映厅');
          if (S.role === 'host') {
            sendSync();
            setTimeout(sendSync, 700);
            setTimeout(sendSync, 1600);
          }
          break;
        }
        if (msg.event === 'peer-left') {
          S.peerOnline = false;
          updateRoomStatus();
          addChat('sys', '对方已离开放映厅');
          endVoice(false);
          break;
        }
        break;
      case 'sync':
        if (S.role === 'guest') applySync(msg);
        break;
      case 'chat':
        addChat('peer', String(msg.text || '').slice(0, CHAT_MAX));
        if (!S.panelOpen) toast('朋友：' + String(msg.text || '').slice(0, 40));
        break;
      case 'rtc-offer':
        void handleOffer(msg.sdp);
        break;
      case 'rtc-answer':
        void handleAnswer(msg.sdp);
        break;
      case 'rtc-ice':
        void handleIce(msg.candidate);
        break;
      case 'rtc-need-offer':
        if (S.role === 'host') void hostNegotiate();
        break;
      default:
        break;
    }
  }

  /* ---------------- 同步播放 ---------------- */
  function hostState() {
    const v = findVideo();
    if (!v) return null;
    return { type: 'sync', t: v.currentTime || 0, p: v.paused, d: v.duration || 0, r: location.hash || '#/', ts: Date.now() };
  }
  function sendSync() {
    if (S.role !== 'host' || !S.connected) return;
    const st = hostState();
    if (!st) return;
    wsSend(st);
  }
  function hookHost() {
    if (S.hostHooked) return;
    S.hostHooked = true;
    if (!S.syncTimer) S.syncTimer = setInterval(sendSync, 1500);
    const onEv = (e) => {
      if (e && e.target && e.target.tagName === 'VIDEO') setTimeout(sendSync, 60);
    };
    ['play', 'pause', 'seeked', 'loadeddata', 'playing', 'ratechange', 'ended'].forEach((ev) =>
      document.addEventListener(ev, onEv, true)
    );
    window.addEventListener('hashchange', () => setTimeout(sendSync, 300));
  }
  function unhookHost() {
    // 计时器与事件监听保留（一次性注册），离开房间后 sendSync 会因为角色不是 host 直接 return
  }

  function applySync(msg) {
    S.lastSync = {
      t: Number(msg.t) || 0,
      p: !!msg.p,
      r: msg.r || '',
      ts: Number(msg.ts) || Date.now(),
    };
    const r = S.lastSync.r;
    const cur = location.hash || '#/';
    if (r && r !== cur) {
      // 房主换集 / 切到别的影片：跟随跳转，等新页面 video 出来再对齐
      try { location.hash = r; } catch (_) {}
      return;
    }
    scheduleApply(0);
  }
  function scheduleApply(delay) {
    clearTimeout(S.applyTimer);
    S.applyTimer = setTimeout(applyVideoState, delay || 0);
  }
  function applyVideoState() {
    const m = S.lastSync;
    if (!m || S.role !== 'guest') return;
    const v = findVideo();
    if (!v || v.readyState < 1) {
      S.applyTries = (S.applyTries || 0) + 1;
      if (S.applyTries < 24) scheduleApply(450);
      return;
    }
    S.applyTries = 0;
    const elapsed = m.p ? 0 : Math.max(0, (Date.now() - m.ts) / 1000);
    const target = m.t + elapsed;
    if (!isFinite(target)) return;
    const cur = v.currentTime || 0;
    const drift = cur - target;
    const limit = m.p ? 0.8 : 1.6;
    if (Math.abs(drift) > limit) {
      try { v.currentTime = target; } catch (_) {}
    }
    if (m.p) {
      if (!v.paused) v.pause();
    } else {
      if (v.paused) {
        const p = v.play();
        if (p && p.catch) {
          p.catch(() => {
            if (S.role === 'guest' && S.lastSync && !S.lastSync.p) tapBtn.classList.add('wp-show');
          });
        }
      }
    }
  }

  /* ---------------- 语音（WebRTC 点对点） ---------------- */
  function ensureAudioEl() {
    if (S.audioEl) return S.audioEl;
    const a = document.createElement('audio');
    a.autoplay = true;
    a.playsInline = true;
    a.setAttribute('playsinline', '');
    a.style.display = 'none';
    document.body.appendChild(a);
    S.audioEl = a;
    return a;
  }
  function ensurePC() {
    if (S.pc) return S.pc;
    if (typeof RTCPeerConnection === 'undefined') {
      toast('当前环境不支持语音通话');
      return null;
    }
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    S.pc = pc;
    pc.onicecandidate = (e) => {
      if (e.candidate) wsSend({ type: 'rtc-ice', candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate });
    };
    pc.onconnectionstatechange = () => {
      if (!S.pc) return;
      updateMicUi();
    };
    pc.ontrack = (e) => {
      const a = ensureAudioEl();
      a.srcObject = e.streams[0] || new MediaStream([e.track]);
      a.play().catch(() => {});
    };
    return pc;
  }
  async function handleIce(candidate) {
    if (!candidate) return;
    const pc = S.pc;
    if (!pc || !pc.remoteDescription || !pc.remoteDescription.type) {
      S.pendingIce.push(candidate);
      return;
    }
    try { await pc.addIceCandidate(candidate); } catch (_) {}
  }
  async function flushIce() {
    const pc = S.pc;
    if (!pc) return;
    while (S.pendingIce.length) {
      const c = S.pendingIce.shift();
      try { await pc.addIceCandidate(c); } catch (_) {}
    }
  }
  async function hostNegotiate() {
    const pc = ensurePC();
    if (!pc || S.role !== 'host') return;
    try {
      if (!S.localStream && !pc.getTransceivers().length) {
        pc.addTransceiver('audio', { direction: 'sendrecv' });
      }
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      wsSend({ type: 'rtc-offer', sdp: pc.localDescription });
    } catch (e) {
      console.warn('[wp] offer', e);
    }
  }
  async function handleOffer(sdp) {
    const pc = ensurePC();
    if (!pc) return;
    try {
      if (S.localStream && !pc.getSenders().some((s) => s.track && s.track.kind === 'audio')) {
        for (const tr of S.localStream.getTracks()) pc.addTrack(tr, S.localStream);
      }
      await pc.setRemoteDescription(sdp);
      await flushIce();
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      wsSend({ type: 'rtc-answer', sdp: pc.localDescription });
    } catch (e) {
      console.warn('[wp] answer', e);
    }
  }
  async function handleAnswer(sdp) {
    const pc = S.pc;
    if (!pc) return;
    try {
      await pc.setRemoteDescription(sdp);
      await flushIce();
    } catch (e) {
      console.warn('[wp] setAnswer', e);
    }
  }

  async function toggleMic() {
    if (!S.micOn) {
      await startVoice();
    } else {
      S.muted = !S.muted;
      if (S.localStream) S.localStream.getAudioTracks().forEach((t) => { t.enabled = !S.muted; });
      updateMicUi();
      toast(S.muted ? '已静音' : '已取消静音');
    }
  }
  async function startVoice() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('当前环境不支持麦克风（需要 HTTPS 或新版 App）');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      S.localStream = stream;
      S.micOn = true;
      S.muted = false;
      ensureAudioEl();
      const pc = ensurePC();
      if (!pc) return;
      if (!pc.getSenders().some((s) => s.track && s.track.kind === 'audio')) {
        for (const tr of stream.getTracks()) pc.addTrack(tr, stream);
      }
      updateMicUi();
      toast('麦克风已开启');
      if (S.role === 'host') await hostNegotiate();
      else wsSend({ type: 'rtc-need-offer' });
    } catch (err) {
      const name = (err && err.name) || '';
      toast(name === 'NotAllowedError' ? '麦克风权限被拒绝了' : '无法使用麦克风：' + (name || '未知错误'));
    }
  }
  function updateMicUi() {
    if (!ui.micBtn) return;
    const pc = S.pc;
    const state = pc ? pc.connectionState || pc.iceConnectionState : '';
    let label = '🎙 开启语音';
    if (S.micOn) label = S.muted ? '🔇 已静音（点此取消）' : (state === 'connected' ? '🎙 语音已连接 · 点此静音' : '🎙 静音');
    ui.micBtn.textContent = label;
    ui.micBtn.classList.toggle('wp-primary', !S.micOn);
    if (ui.voiceEndBtn) ui.voiceEndBtn.style.display = S.micOn || pc ? '' : 'none';
  }
  function endVoice(showToast) {
    if (S.pc) {
      try { S.pc.onicecandidate = null; S.pc.ontrack = null; S.pc.close(); } catch (_) {}
      S.pc = null;
    }
    if (S.localStream) {
      try { S.localStream.getTracks().forEach((t) => t.stop()); } catch (_) {}
      S.localStream = null;
    }
    if (S.audioEl) {
      try { S.audioEl.srcObject = null; } catch (_) {}
    }
    S.pendingIce = [];
    const had = S.micOn;
    S.micOn = false;
    S.muted = false;
    updateMicUi();
    if (showToast && had) toast('语音已断开');
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    if (document.getElementById('wp-fab')) return;
    buildUI();
    try {
      const q = new URLSearchParams(location.search).get('watch');
      if (q && CODE_RE.test(q.toUpperCase())) {
        S.invited = q.toUpperCase();
      }
    } catch (_) {}
    updateFab();
    if (S.invited) {
      // 收到邀请链接：自动打开面板并预填房间码
      togglePanel(true);
      renderLobby();
    }
    // 页面离开时断开
    window.addEventListener('pagehide', () => {
      try { if (S.ws) S.ws.close(); } catch (_) {}
      endVoice(false);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();