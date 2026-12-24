/* 幕境 LUMIÈRE ·「一起看」放映厅（网页 / PWA / Android WebView 通用独立模块）
 * 房间服务：Cloudflare Worker + Durable Object（watch-party/worker.js）
 * 能力：2 人同步观影（双向操作、画面自动对齐）/ 文字聊天 / WebRTC 点对点语音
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
    slot: 0, // 服务端分配的槽位 1/2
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
    audioUnlockBound: false,
    actx: null,
    remoteStream: null, // 对方语音流
    audioSrc: null, // WebAudio：远端流音源节点
    gainNode: null, // WebAudio：对方通话音量（0~2 倍）
    usingWebAudio: false, // 对方语音是否正走 WebAudio（可调音量）
    voiceVol: 1, // 对方通话音量倍率（持久化）
    voiceTimer: null, // 语音看门狗（防视频开播/切后台后单边无声）
    lastConnOkAt: 0,
    lastRenegoAt: 0,
    pendingIce: [],
    lastSync: null,
    applyTimer: null,
    syncHooked: false,
    heartTimer: null,
    broadcastTimer: null,
    rateFixTimer: null,
    leader: false, // 最后操作播放的人负责广播状态（任一方都可以成为 leader）
    lastLocalAt: 0, // 本机最后一次播放操作时间（本地时钟）
    lastActionAt: 0, // 本机最后一次操作换算到服务端时钟（用于判断“谁的操作更新”）
    lastGotSyncAt: 0, // 最近一次收到并采纳对方同步的时间（本地时钟，用于无主时兜底对齐）
    remoteUntil: 0, // 应用远端同步期间的静默截止时间（不回声广播）
    clockSkew: 0, // 服务端时钟 - 本地时钟
    clockSkewSet: false,
    baseRate: 1, // 期望倍速（不含追赶微调）
    exited: false, // 本机主动退出了播放页（不再被拉回）
    applyTries: 0,
    invited: '',
  };

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const findVideo = () => document.querySelector('video');
  const normHash = (h) => {
    let s = String(h || '').split('?')[0].replace(/^#/, '');
    if (!s.startsWith('/')) s = '/' + s;
    return s || '/';
  };
  const isPlayRoute = (h) => /^\/play\//.test(normHash(h));

  /* ---------------- 样式 ---------------- */
  const STYLE = `
  #wp-fab{position:fixed;right:14px;bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:12010;display:flex;align-items:center;gap:6px;
    padding:9px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.14);
    background:rgba(18,20,28,.72);-webkit-backdrop-filter:blur(18px) saturate(1.5);backdrop-filter:blur(18px) saturate(1.5);
    color:#f3f5fa;font:600 13px/1 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;letter-spacing:.02em;
    box-shadow:0 8px 24px rgba(0,0,0,.42);cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent;transition:transform .16s ease,background .16s ease,opacity .16s ease}
  #wp-fab:active{transform:scale(.94);background:rgba(32,36,48,.86)}
  #wp-fab .wp-dot{width:7px;height:7px;border-radius:50%;background:#3ddc84;box-shadow:0 0 8px #3ddc84;display:none}
  #wp-fab.wp-in .wp-dot{display:block}
  #wp-panel{position:fixed;right:12px;left:auto;bottom:calc(140px + env(safe-area-inset-bottom,0px));width:min(360px,calc(100vw - 24px));max-height:min(70vh,560px);
    z-index:12020;display:none;flex-direction:column;overflow:hidden;border-radius:22px;border:1px solid rgba(255,255,255,.14);
    background:rgba(14,16,24,.94);-webkit-backdrop-filter:blur(24px) saturate(1.5);backdrop-filter:blur(24px) saturate(1.5);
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
  .wp-volrow{gap:8px}
  .wp-vollab{flex:none;font-size:12px;color:#9aa3b3;white-space:nowrap}
  .wp-volval{flex:none;width:40px;text-align:right;font-size:12px;color:#cfd4de;font-variant-numeric:tabular-nums}
  .wp-range{flex:1;min-width:0;height:24px;margin:0;accent-color:#f4f6fb;background:transparent}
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
  .wp-toast{position:fixed;left:50%;bottom:calc(150px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:12040;
    padding:9px 16px;border-radius:999px;background:rgba(20,22,30,.92);border:1px solid rgba(255,255,255,.12);
    color:#fff;font:13px/1.3 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;pointer-events:none;opacity:0;transition:opacity .2s ease}
  .wp-toast.wp-show{opacity:1}
  #wp-tap{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:12030;padding:12px 20px;border-radius:999px;
    border:none;background:#f4f6fb;color:#0b0d13;font:700 14px/1.2 -apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;
    box-shadow:0 12px 36px rgba(0,0,0,.6);cursor:pointer;display:none}
  #wp-tap.wp-show{display:block}
  /* 播放页里：入口浮在播放器控制层之上，位置避开底部进度条，常驻可见 */
  body:has(.player) #wp-fab{right:calc(10px + env(safe-area-inset-right,0px));bottom:calc(118px + env(safe-area-inset-bottom,0px));padding:8px 12px;font-size:12px}
  body:has(.player) #wp-panel{bottom:calc(166px + env(safe-area-inset-bottom,0px));max-height:min(64vh,520px)}
  body:has(.player-sheet) #wp-fab{opacity:0;pointer-events:none}
  @media (orientation:landscape) and (max-height:540px){
    body:has(.player) #wp-fab{bottom:calc(58px + env(safe-area-inset-bottom,0px))}
    body:has(.player) #wp-panel{bottom:calc(100px + env(safe-area-inset-bottom,0px));max-height:70vh}
  }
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
    body.appendChild(el('div', 'wp-hint', '两个人一起看同一部片子：任一方创建放映厅，把房间码或邀请链接发给朋友，朋友加入后两边都能操作，画面会自动对齐，还能语音和打字聊天。'));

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
      // 若配置了同步码且开启了通知，给同一同步码的其他设备推一条「一起看邀请」
      try { if (S.role === 'host' && window.__cvNotifyWatchRoom) window.__cvNotifyWatchRoom(S.code); } catch (_) {}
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

    // 对方通话音量（0~200%，iOS 上音量为只读，靠 WebAudio 增益调节）
    const volRow = el('div', 'wp-row wp-volrow');
    volRow.appendChild(el('span', 'wp-vollab', '🔊 对方音量'));
    const vol = document.createElement('input');
    vol.type = 'range';
    vol.min = '0';
    vol.max = '200';
    vol.step = '5';
    vol.className = 'wp-range';
    vol.setAttribute('aria-label', '对方通话音量');
    vol.value = String(Math.round(S.voiceVol * 100));
    const volVal = el('span', 'wp-volval', Math.round(S.voiceVol * 100) + '%');
    vol.addEventListener('input', () => {
      const v = Math.max(0, Math.min(2, Number(vol.value) / 100 || 0));
      S.voiceVol = v;
      saveVoiceVol(v);
      applyVoiceVol();
    });
    volRow.appendChild(vol);
    volRow.appendChild(volVal);
    body.appendChild(volRow);
    ui.vol = vol;
    ui.volVal = volVal;

    const voiceHint = el('div', 'wp-hint', '语音是点对点直连；第一次开启需要允许麦克风权限，两边都点「开启语音」即可通话。若外放有明显回音，建议戴耳机（或把手机外放音量调小一点）。');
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
    else if (S.role === 'host') text = S.peerOnline ? '朋友已加入 · 任一方播放 / 暂停 / 拖动进度，两边自动对齐' : '等待朋友加入…（把房间码 / 邀请链接发给对方）';
    else text = '已加入 · 双向同步：谁操作都可以，两边画面自动对齐';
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
      S.leader = false;
      S.lastLocalAt = 0;
      S.lastActionAt = 0;
      S.lastGotSyncAt = 0;
      S.clockSkewSet = false;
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
    clearTimeout(S.broadcastTimer);
    clearTimeout(S.rateFixTimer);
    S.code = '';
    S.role = '';
    S.slot = 0;
    S.wsBaseIdx = 0;
    S.connected = false;
    S.peerOnline = false;
    S.leader = false;
    S.lastLocalAt = 0;
    S.lastActionAt = 0;
    S.lastGotSyncAt = 0;
    S.lastSync = null;
    S.clockSkewSet = false;
    S.baseRate = 1;
    S.exited = false;
    S.applyTries = 0;
    endVoice(false);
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
      case 'pong': {
        const st = Number(msg.t) || 0;
        if (st) {
          const skew = st - Date.now();
          if (!S.clockSkewSet || skew > S.clockSkew) { S.clockSkew = skew; S.clockSkewSet = true; }
        }
        break;
      }
      case 'sys':
        if (msg.event === 'welcome') {
          S.slot = Number(msg.slot) || 0;
          wsSend({ type: 'ping' });
          S.role = msg.slot === 1 ? 'host' : 'guest';
          S.clockSkewSet = false;
          updateRoomStatus();
          if (Number(msg.peers) > 0) {
            // 房间里已经有人：要一份最新播放状态来对齐
            S.peerOnline = true;
            updateRoomStatus();
            setTimeout(() => wsSend({ type: 'sync-req' }), 220);
          } else {
            S.leader = true;
          }
          break;
        }
        if (msg.event === 'full') { S.roomFull = true; break; }
        if (msg.event === 'peer-joined') {
          S.peerOnline = true;
          updateRoomStatus();
          addChat('sys', '对方已加入放映厅');
          // 房间里原有的这位把当前状态发给新来的；只发一次 —— 对方 welcome 后会自动 sync-req，
          // 之后靠心跳持续校准。多余的延时重发会和对方刚发生的操作撞车（旧状态盖新操作）。
          markLocalAction();
          sendSync();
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
      case 'sync': {
        const from = Number(msg.from) || 0;
        if (from && S.slot && from === S.slot) break;
        const serverTs = Number(msg.ts) || Date.now();
        const skew = serverTs - Date.now();
        if (!S.clockSkewSet) { S.clockSkew = skew; S.clockSkewSet = true; }
        else if (skew > S.clockSkew) S.clockSkew = skew; // 取最小延迟样本
        // 用“操作发生时间（服务端时钟）”判断谁更新：心跳虽然刚发出，但带的是 leader 上次操作的时间，
        // 不会把对方刚做的操作盖掉；对方操作更新则采纳并跟随。几乎同时（±20ms）则房主（小 slot）优先。
        const at = Number(msg.at) || 0;
        const mine = S.lastActionAt || 0;
        if (mine && at) {
          if (at < mine - 20) break;
          if (Math.abs(at - mine) <= 20 && from && S.slot && from > S.slot) break;
        }
        if (at > mine) S.lastActionAt = at;
        S.leader = false;
        S.lastGotSyncAt = Date.now();
        applySync(msg);
        break;
      }
      case 'sync-req':
        // 对方在等最新状态：leader 回一份；极小概率双方都不是 leader 时由房主接管，避免两边干等
        if (findVideo()) {
          if (!S.leader && S.slot === 1 && S.peerOnline) markLocalAction();
          if (S.leader) sendSync();
        }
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
        if (S.role === 'host') void hostNegotiate(true);
        break;
      case 'rtc-bye':
        // 对方主动挂断了语音：本端也收起，避免看门狗又把连接拉回来
        if (S.micOn || S.pc) { endVoice(false); toast('对方已断开语音'); }
        break;
      default:
        break;
    }
  }

  /* ---------------- 同步播放（双向） ---------------- */
  function markLocalAction() {
    S.leader = true;
    const now = Date.now();
    S.lastLocalAt = now;
    S.lastActionAt = now + (S.clockSkewSet ? S.clockSkew : 0);
  }
  function localState() {
    const v = findVideo();
    if (!v) return null;
    return {
      type: 'sync',
      t: v.currentTime || 0,
      p: v.paused,
      d: v.duration || 0,
      r: location.hash || '#/',
      rate: S.baseRate || 1,
      at: S.lastActionAt || 0,
    };
  }
  function sendSync() {
    if (!S.connected || !S.role) return;
    const st = localState();
    if (!st) return;
    wsSend(st);
  }
  function scheduleBroadcast(delay) {
    clearTimeout(S.broadcastTimer);
    S.broadcastTimer = setTimeout(() => { S.broadcastTimer = null; sendSync(); }, delay == null ? 60 : delay);
  }

  // 本机对播放器的任何操作（播放 / 暂停 / 拖动 / 倍速 / 换集）都会成为新的 leader 并广播；
  // 不区分房主还是朋友 —— 两边都能操作，后操作的一方为准。
  function hookSync() {
    if (S.syncHooked) return;
    S.syncHooked = true;
    const onMediaEvent = (e) => {
      const t = e.target;
      if (!t || t.tagName !== 'VIDEO') return;
      if (!S.code || !S.connected) {
        if (e.type === 'ratechange') S.baseRate = t.playbackRate || 1;
        return;
      }
      if (S.exited) return;
      const m = S.lastSync;
      if (Date.now() < S.remoteUntil && m) {
        // 正在应用远端状态：只有和远端目标一致的“回声事件”才忽略；
        // 用户此时本机操作出的新状态（暂停/拖动/改速）照样生效并广播。
        let same = false;
        if (e.type === 'ratechange') {
          const base = m.rate || 1;
          same = Math.abs((t.playbackRate || 1) - base) <= Math.max(0.02, base * 0.15);
        } else if (e.type === 'play' || e.type === 'pause' || e.type === 'ended') {
          same = e.type === 'ended' ? !!m.p : !!t.paused === !!m.p;
        } else if (e.type === 'seeked') {
          const rate = m.rate || 1;
          const el2 = m.p ? 0 : Math.max(0, (Date.now() + S.clockSkew - m.ts) / 1000) * rate;
          const tgt = m.t + Math.min(el2, 15);
          same = Math.abs((t.currentTime || 0) - tgt) < 3.2;
        }
        if (same) return;
      }
      if (e.type === 'ratechange') S.baseRate = t.playbackRate || 1;
      markLocalAction();
      scheduleBroadcast(60);
    };
    ['play', 'pause', 'seeked', 'ratechange', 'ended'].forEach((ev) =>
      document.addEventListener(ev, onMediaEvent, true)
    );
    // 新视频加载完成：若不是 leader，主动要一份最新状态
    document.addEventListener('loadeddata', (e) => {
      const t = e.target;
      if (!t || t.tagName !== 'VIDEO') return;
      if (!S.code || !S.connected || S.leader) return;
      setTimeout(() => { if (S.code && S.connected && !S.leader) wsSend({ type: 'sync-req' }); }, 350);
    }, true);
    // 本机换集 / 返回
    window.addEventListener('hashchange', () => {
      if (!S.code) return;
      const cur = normHash(location.hash);
      if (Date.now() < S.remoteUntil) return; // 远端同步驱动的跳转
      if (isPlayRoute(cur)) {
        S.exited = false;
        markLocalAction();
        const t0 = S.lastLocalAt;
        // 等路由/播放器挂好新视频后再补发一次；期间对方若有操作（lastLocalAt 变了）就不补发
        setTimeout(() => { if (S.leader && S.lastLocalAt === t0 && S.code && S.connected) sendSync(); }, 500);
      } else {
        // 本机主动退出播放页：不再被对方的进度拉回
        S.exited = true;
        S.leader = false;
      }
    });
    // 心跳：leader 每 1 秒检查一次 —— 是 leader 就广播进度；长时间收不到对方状态（双方都不是 leader
    // 的极小概率竞态）则由房主接管状态或向对方要一份，保证不会两边各播各的
    if (!S.heartTimer) {
      S.heartTimer = setInterval(() => {
        if (!S.code || !S.connected || !S.role) return;
        if (Date.now() - (S.lastPingAt || 0) > 8000) { S.lastPingAt = Date.now(); wsSend({ type: 'ping' }); }
        if (S.leader) { sendSync(); return; }
        if (!S.peerOnline) return;
        if (Date.now() - (S.lastGotSyncAt || 0) < 3200) return;
        if (S.slot === 1) {
          markLocalAction();
          sendSync();
        } else {
          wsSend({ type: 'sync-req' });
        }
      }, 1000);
    }
    // 从后台切回来：重新对齐一次
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (!S.code || !S.connected || !S.role) return;
      if (S.leader) sendSync();
      else wsSend({ type: 'sync-req' });
    });
  }

  function applySync(msg) {
    const m = {
      t: Number(msg.t) || 0,
      p: !!msg.p,
      r: msg.r || '',
      ts: Number(msg.ts) || Date.now(),
      rate: Number(msg.rate) > 0 ? Number(msg.rate) : 1,
    };
    S.lastSync = m;
    const target = m.r ? normHash(m.r) : '';
    const cur = normHash(location.hash);
    if (target && target !== cur) {
      // 对方换集 / 进了播放页：只跟随到播放页；本机已退出的不强行拉回
      if (!isPlayRoute(target) || S.exited) return;
      S.remoteUntil = Date.now() + 1600;
      try { location.hash = '#' + target; } catch (_) {}
      scheduleApply(700);
      return;
    }
    scheduleApply(0);
  }
  function scheduleApply(delay) {
    clearTimeout(S.applyTimer);
    S.applyTimer = setTimeout(applyVideoState, delay || 0);
  }
  function cancelRateFix() {
    clearTimeout(S.rateFixTimer);
    S.rateFixTimer = null;
  }
  function applyVideoState() {
    const m = S.lastSync;
    if (!m) return;
    if (S.exited) return;
    const v = findVideo();
    if (!v || v.readyState < 1) {
      S.applyTries = (S.applyTries || 0) + 1;
      if (S.applyTries < 30) scheduleApply(400);
      return;
    }
    if (v.seeking) { scheduleApply(180); return; } // 本机正在拖动：等它落定，别把进度拽回去
    S.applyTries = 0;
    const rate = m.rate > 0 ? m.rate : 1;
    if (Math.abs((S.baseRate || 1) - rate) > 0.01) S.baseRate = rate;
    const elapsed = m.p ? 0 : Math.max(0, (Date.now() + S.clockSkew - m.ts) / 1000) * rate;
    const target = m.t + Math.min(elapsed, 15);
    if (!isFinite(target)) return;
    const cur = v.currentTime || 0;
    const drift = cur - target; // >0 本地超前，<0 本地落后
    let changed = false;
    const mark = (ms) => { S.remoteUntil = Math.max(S.remoteUntil, Date.now() + ms); changed = true; };

    if (m.p) {
      cancelRateFix();
      if (!v.paused) { mark(900); try { v.pause(); } catch (_) {} }
      if (Math.abs(drift) > 0.4) { mark(1200); try { v.currentTime = Math.max(0, target); } catch (_) {} }
      if (Math.abs((v.playbackRate || 1) - rate) > 0.02) { mark(600); try { v.playbackRate = rate; } catch (_) {} }
      return;
    }

    if (v.paused) {
      mark(900);
      try {
        const p = v.play();
        if (p && p.catch) {
          p.catch(() => {
            if (S.lastSync && !S.lastSync.p) tapBtn.classList.add('wp-show');
          });
        }
      } catch (_) {}
    }

    if (Math.abs(drift) > 2.2) {
      // 偏差太大：直接对齐时间点
      cancelRateFix();
      mark(1400);
      try { v.currentTime = Math.max(0, target); } catch (_) {}
      try { v.playbackRate = rate; } catch (_) {}
    } else if (Math.abs(drift) > 0.3) {
      // 偏差不大：微调播放速率平滑追赶，避免画面跳一下（音画不脱节）
      const adj = Math.abs(drift) > 0.9 ? 0.12 : 0.06;
      const want = Math.max(0.25, Math.min(4, rate * (drift > 0 ? 1 - adj : 1 + adj)));
      if (Math.abs((v.playbackRate || 1) - want) > 0.015) { mark(600); try { v.playbackRate = want; } catch (_) {} }
      clearTimeout(S.rateFixTimer);
      const ms = Math.min(8000, Math.max(700, (Math.abs(drift) / (rate * adj)) * 1000));
      S.rateFixTimer = setTimeout(() => {
        S.rateFixTimer = null;
        if (S.exited) return;
        const vv = findVideo();
        if (vv && !vv.paused) {
          S.remoteUntil = Math.max(S.remoteUntil, Date.now() + 500);
          try { vv.playbackRate = S.baseRate || 1; } catch (_) {}
        }
      }, ms);
    } else if (Math.abs((v.playbackRate || 1) - rate) > 0.02) {
      cancelRateFix();
      mark(600);
      try { v.playbackRate = rate; } catch (_) {}
    }
    if (!changed) S.remoteUntil = Math.max(S.remoteUntil, Date.now() + 120);
  }

  /* ---------------- 语音（WebRTC 点对点） ---------------- */
  const VOICE_VOL_KEY = 'cv.wp.voiceVol';
  function loadVoiceVol() {
    try {
      const v = parseFloat(localStorage.getItem(VOICE_VOL_KEY));
      if (isFinite(v) && v >= 0 && v <= 2) return v;
    } catch (_) {}
    return 1;
  }
  function saveVoiceVol(v) {
    try { localStorage.setItem(VOICE_VOL_KEY, String(v)); } catch (_) {}
  }
  function applyVoiceVol() {
    if (S.gainNode) { try { S.gainNode.gain.value = S.voiceVol; } catch (_) {} }
    if (!S.usingWebAudio && S.audioEl) { try { S.audioEl.volume = Math.max(0, Math.min(1, S.voiceVol)); } catch (_) {} }
    if (ui.volVal) ui.volVal.textContent = Math.round(S.voiceVol * 100) + '%';
    if (ui.vol) {
      const want = String(Math.round(S.voiceVol * 100));
      if (ui.vol.value !== want) ui.vol.value = want;
    }
  }
  function ensureAudioEl() {
    if (S.audioEl) return S.audioEl;
    const a = document.createElement('audio');
    a.autoplay = true;
    a.playsInline = true;
    a.setAttribute('playsinline', '');
    a.setAttribute('webkit-playsinline', '');
    a.style.display = 'none';
    document.body.appendChild(a);
    S.audioEl = a;
    return a;
  }
  function ensureActx() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!S.actx) {
        try { S.actx = new AC({ latencyHint: 'interactive' }); } catch (_) { S.actx = new AC(); }
      }
      if (S.actx.state === 'suspended' && S.actx.resume) S.actx.resume().catch(() => {});
      return S.actx;
    } catch (_) {
      return null;
    }
  }
  function tryPlayEl() {
    const a = S.audioEl;
    if (!a || !a.srcObject) return;
    if (!a.paused) return;
    try {
      const p = a.play();
      if (p && p.catch) p.catch(() => {});
    } catch (_) {}
  }
  function resumeVoiceAudio() {
    try {
      if (S.actx && S.actx.state === 'suspended') S.actx.resume().catch(() => {});
    } catch (_) {}
    tryPlayEl();
  }
  function unlockAudioSession() {
    // 在用户点击手势里先解锁音频会话（iOS PWA 要求），保证远端语音能自动播放
    ensureActx();
    try {
      const a = ensureAudioEl();
      if (a.paused) {
        const p = a.play();
        if (p && p.catch) p.catch(() => {});
      }
    } catch (_) {}
  }
  function stopRemoteAudio() {
    try { if (S.audioSrc) S.audioSrc.disconnect(); } catch (_) {}
    try { if (S.gainNode) S.gainNode.disconnect(); } catch (_) {}
    S.audioSrc = null;
    S.gainNode = null;
    if (S.audioEl) { try { S.audioEl.srcObject = null; } catch (_) {} }
    S.usingWebAudio = false;
    S.remoteStream = null;
  }
  function attachRemoteAudio(stream) {
    if (!stream) return;
    // 先拆掉旧的输出，保证同一路声音只播一遍（播放两遍听起来就像回音/重影）
    try { if (S.audioSrc) S.audioSrc.disconnect(); } catch (_) {}
    try { if (S.gainNode) S.gainNode.disconnect(); } catch (_) {}
    S.audioSrc = null;
    S.gainNode = null;
    if (S.audioEl) { try { S.audioEl.srcObject = null; } catch (_) {} }
    S.remoteStream = stream;
    S.usingWebAudio = false;
    // 首选 WebAudio：iOS 上 <audio>.volume 只读；而且视频开播后 <audio> 的音频会话容易被系统掐掉（单边无声）。
    // 走 AudioContext 后能用 GainNode 调「对方音量」，视频/切后台抢走音频会话时也更容易自愈。
    try {
      const ctx = S.actx || ensureActx();
      if (ctx) {
        const src = ctx.createMediaStreamSource(stream);
        const gain = ctx.createGain();
        gain.gain.value = S.voiceVol;
        src.connect(gain);
        gain.connect(ctx.destination);
        S.audioSrc = src;
        S.gainNode = gain;
        S.usingWebAudio = true;
        if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(() => {});
        armVoiceWatchdog();
        return;
      }
    } catch (e) {
      console.warn('[wp] webaudio remote', e);
    }
    // 回退：没有 AudioContext 的环境用 <audio> 播
    const a = ensureAudioEl();
    a.srcObject = stream;
    try { a.volume = Math.max(0, Math.min(1, S.voiceVol)); } catch (_) {}
    tryPlayEl();
    armVoiceWatchdog();
  }
  function armVoiceWatchdog() {
    if (S.voiceTimer) return;
    S.voiceTimer = setInterval(voiceTick, 700);
  }
  function stopVoiceWatchdog() {
    if (S.voiceTimer) { clearInterval(S.voiceTimer); S.voiceTimer = null; }
  }
  function voiceTick() {
    const pc = S.pc;
    if (!pc) { stopVoiceWatchdog(); return; }
    // 1) 远端音轨体检：没挂上或流断了就重新挂
    let rTrack = null;
    try {
      const rs = pc.getReceivers ? pc.getReceivers() : [];
      rTrack = rs.map((r) => r.track).find((t) => t && t.kind === 'audio' && t.readyState === 'live') || null;
    } catch (_) {}
    if (rTrack) {
      const alive = S.remoteStream && S.remoteStream.getAudioTracks().some((t) => t.readyState === 'live');
      const routed = S.usingWebAudio || (S.audioEl && S.audioEl.srcObject);
      if (!alive || !routed) attachRemoteAudio(new MediaStream([rTrack]));
    }
    // 2) 输出通道体检：被系统挂起就拉回来
    if (S.usingWebAudio && S.actx) {
      if (S.actx.state === 'suspended' && S.actx.resume) S.actx.resume().catch(() => {});
    } else if (S.audioEl && S.audioEl.srcObject) {
      tryPlayEl();
    }
    // 3) 连接断了自动重协商（ICE restart），不用手动关掉再重开语音
    const st = pc.connectionState || pc.iceConnectionState || '';
    if (st === 'connected') S.lastConnOkAt = Date.now();
    if ((st === 'failed' || st === 'disconnected') && S.micOn) {
      if (Date.now() - S.lastConnOkAt > 3500 && Date.now() - S.lastRenegoAt > 6000) {
        S.lastRenegoAt = Date.now();
        if (S.role === 'host') void hostNegotiate(true);
        else wsSend({ type: 'rtc-need-offer' });
      }
    }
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
      if (pc.connectionState === 'connected') {
        S.lastConnOkAt = Date.now();
        try {
          const rs = pc.getReceivers ? pc.getReceivers() : [];
          const t = rs.map((r) => r.track).find((x) => x && x.kind === 'audio');
          if (t && !S.remoteStream) attachRemoteAudio(new MediaStream([t]));
        } catch (_) {}
      }
      updateMicUi();
    };
    pc.oniceconnectionstatechange = () => {
      if (!S.pc) return;
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        S.lastConnOkAt = Date.now();
        if (!S.remoteStream) {
          try {
            const rs = pc.getReceivers ? pc.getReceivers() : [];
            const t = rs.map((r) => r.track).find((x) => x && x.kind === 'audio');
            if (t) attachRemoteAudio(new MediaStream([t]));
          } catch (_) {}
        }
      }
      updateMicUi();
    };
    pc.ontrack = (e) => {
      try { if (e.receiver) { e.receiver.playoutDelayHint = 0; e.receiver.jitterBufferTarget = 0; } } catch (_) {}
      const stream = (e.streams && e.streams[0]) || new MediaStream([e.track]);
      attachRemoteAudio(stream);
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
  async function attachLocalTrack(pc, stream) {
    const track = stream.getAudioTracks().find((t) => t.readyState === 'live') || stream.getAudioTracks()[0];
    if (!track) return;
    if (pc.getSenders().some((s) => s.track && s.track.kind === 'audio')) return;
    let tr = null;
    try {
      const trs = pc.getTransceivers ? pc.getTransceivers() : [];
      tr = trs.find((t) => !(t.sender && t.sender.track) && t.receiver && t.receiver.track && t.receiver.track.kind === 'audio');
    } catch (_) {}
    try {
      if (tr) {
        await tr.sender.replaceTrack(track);
        try { if (tr.direction === 'recvonly') tr.direction = 'sendrecv'; } catch (_) {}
        return;
      }
      pc.addTrack(track, stream);
    } catch (_) {
      try { pc.addTrack(track, stream); } catch (_) {}
    }
  }
  async function hostNegotiate(restart) {
    const pc = ensurePC();
    if (!pc || S.role !== 'host') return;
    try {
      if (pc.signalingState && pc.signalingState !== 'stable') return; // 上一轮还没协商完，别叠 offer
      if (!pc.getTransceivers().length) pc.addTransceiver('audio', { direction: 'sendrecv' });
      if (S.localStream) await attachLocalTrack(pc, S.localStream);
      const offer = await pc.createOffer(restart ? { iceRestart: true } : undefined);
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
      // 重协商（ICE 重启）时可能还停在上一次 offer：先回滚到 stable，否则 setRemoteDescription 会失败
      if (pc.signalingState === 'have-local-offer') {
        try { await pc.setLocalDescription({ type: 'rollback' }); } catch (_) {}
      }
      await pc.setRemoteDescription(sdp);
      await flushIce();
      if (S.localStream) await attachLocalTrack(pc, S.localStream);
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
      unlockAudioSession();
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
    unlockAudioSession();
    try {
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
            googEchoCancellation: true,
            googAutoGainControl: true,
            googNoiseSuppression: true,
            googHighpassFilter: true,
          },
        });
      } catch (e0) {
        // 个别老 WebView 不认识扩展约束：退回基础约束再试一次
        if (e0 && (e0.name === 'TypeError' || e0.name === 'OverconstrainedError' || e0.name === 'NotSupportedError')) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        } else {
          throw e0;
        }
      }
      S.localStream = stream;
      S.micOn = true;
      S.muted = false;
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (_) {}
      try { window.__cvWake && window.__cvWake.acquire(); } catch (_) {}
      ensureAudioEl();
      const pc = ensurePC();
      if (!pc) {
        try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
        S.localStream = null;
        S.micOn = false;
        return;
      }
      // 尽量再向系统重申一次回声消除
      try {
        const tr = stream.getAudioTracks()[0];
        if (tr && tr.applyConstraints) {
          const p = tr.applyConstraints({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
          if (p && p.catch) p.catch(() => {});
        }
      } catch (_) {}
      await attachLocalTrack(pc, stream);
      updateMicUi();
      armVoiceWatchdog();
      toast('麦克风已开启');
      if (S.role === 'host') await hostNegotiate();
      else wsSend({ type: 'rtc-need-offer' });
    } catch (err) {
      const name = (err && err.name) || '';
      toast(name === 'NotAllowedError' ? '麦克风权限被拒绝了' : name === 'InvalidStateError' ? '麦克风正被占用，请关掉其他录音/通话后再试' : '无法使用麦克风：' + (name || '未知错误'));
    }
  }
  function updateMicUi() {
    if (!ui.micBtn) return;
    const pc = S.pc;
    const state = pc ? (pc.connectionState || pc.iceConnectionState) : '';
    let label = '🎙 开启语音';
    if (S.micOn) {
      if (S.muted) label = '🔇 已静音（点此取消）';
      else if (state === 'connected' || state === 'completed') label = '🎙 语音已连接 · 点此静音';
      else label = '🎙 正在连接…（点此静音）';
    }
    ui.micBtn.textContent = label;
    ui.micBtn.classList.toggle('wp-primary', !S.micOn);
    if (ui.voiceEndBtn) ui.voiceEndBtn.style.display = S.micOn || pc ? '' : 'none';
  }
  function endVoice(showToast) {
    stopVoiceWatchdog();
    if (S.pc) {
      try {
        S.pc.onicecandidate = null;
        S.pc.ontrack = null;
        S.pc.onconnectionstatechange = null;
        S.pc.oniceconnectionstatechange = null;
        S.pc.close();
      } catch (_) {}
      S.pc = null;
    }
    if (S.localStream) {
      try { S.localStream.getTracks().forEach((t) => t.stop()); } catch (_) {}
      S.localStream = null;
    }
    stopRemoteAudio();
    S.pendingIce = [];
    S.lastConnOkAt = 0;
    const had = S.micOn;
    S.micOn = false;
    S.muted = false;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (_) {}
    try { window.__cvWake && window.__cvWake.release(); } catch (_) {}
    updateMicUi();
    if (showToast && had) {
      wsSend({ type: 'rtc-bye' });
      toast('语音已断开');
    }
  }

  /* ---------------- 启动 ---------------- */
  function init() {
    if (document.getElementById('wp-fab')) return;
    S.voiceVol = loadVoiceVol();
    buildUI();
    hookSync();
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
    // 供其他模块（如播放器菜单）唤起放映厅
    window.__wp = { open: () => togglePanel(true), close: () => togglePanel(false), code: () => S.code, _debug: () => S };
    // 任何点击 / 切回前台 / 视频开播：顺手把被系统挂起的对方语音拉回来（视频抢音频会话后的自愈）
    document.addEventListener('pointerdown', () => { resumeVoiceAudio(); }, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { resumeVoiceAudio(); try { voiceTick(); } catch (_) {} }
    });
    document.addEventListener('play', (e) => {
      if (e.target && e.target.tagName === 'VIDEO' && (S.micOn || S.pc)) {
        setTimeout(() => { resumeVoiceAudio(); try { voiceTick(); } catch (_) {} }, 120);
      }
    }, true);
    window.addEventListener('focus', () => { resumeVoiceAudio(); });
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