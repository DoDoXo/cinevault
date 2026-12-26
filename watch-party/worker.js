// 幕境 LUMIÈRE · Cloudflare Worker 后端
// 1) 「一起看」放映厅房间服务（/watch-api/room/<CODE>/ws）：DO 转发 WebSocket 消息，不落盘
// 2) 跨端同步（/watch-api/sync/<SYNC_CODE>）：按同步码合并收藏/追剧/观看进度（含删除墓碑、按条目 LWW）
// 3) Web Push 通知（/watch-api/push/*）：VAPID + aes128gcm 加密推送（一起看邀请通知）
// 注意：主站同源路由 yingxia.cc.cd/watch-api/* 与 workers.dev 根路径同时可用

const ROOM_WINDOW_SECONDS = 60 * 60 * 6;
const MAX_PEERS = 2;
const MAX_WS_BYTES = 32 * 1024;
const CODE_RE = /^[A-Z0-9]{6,12}$/;

const ALLOWED_PUSH_EXACT_HOSTS = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "web.push.apple.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
]);

const ALLOWED_PUSH_HOST_SUFFIXES = [
  ".push.apple.com",
  ".notify.windows.com",
  ".push.services.mozilla.com",
  ".push.samsungosp.com",
];

const ALLOWED_NOTIFY_HOSTS = new Set([
  "yingxia.cc.cd",
  "dodoxo.github.io",
  "cinevault-app.pages.dev",
]);

export function isAllowedPushEndpoint(raw) {
  if (typeof raw !== "string" || raw.length > 1024) return false;
  let u;
  try {
    u = new URL(raw);
  } catch (_) {
    return false;
  }
  if (u.protocol !== "https:") return false;
  if (u.username || u.password) return false;
  if (u.port && u.port !== "443") return false;
  const host = u.hostname.toLowerCase();
  if (!host || host === "localhost" || /^[0-9.]+$/.test(host) || host.includes(":")) return false;
  if (ALLOWED_PUSH_EXACT_HOSTS.has(host)) return true;
  return ALLOWED_PUSH_HOST_SUFFIXES.some((suf) => host.endsWith(suf) && host.length > suf.length);
}

export function isAllowedNotifyUrl(raw) {
  if (raw == null || raw === "") return true;
  if (typeof raw !== "string" || raw.length > 500) return false;
  const s = raw.trim();
  if (!s) return true;
  if ((s.startsWith("/") && !s.startsWith("//")) || s.startsWith("./")) return true;
  let u;
  try {
    u = new URL(s);
  } catch (_) {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const host = u.hostname.toLowerCase();
  return ALLOWED_NOTIFY_HOSTS.has(host) || host.endsWith(".cinevault-app.pages.dev");
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/* ============================ VAPID / Web Push ============================ */
function b64uDec(str) {
  const s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = s + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function b64uEnc(bytes) {
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function vapidPublicBytes(jwk) {
  const x = b64uDec(jwk.x), y = b64uDec(jwk.y);
  const out = new Uint8Array(65);
  out[0] = 4;
  out.set(x, 1);
  out.set(y, 33);
  return out;
}
function parseVapid(env) {
  const raw = env.VAPID_PRIVATE_KEY;
  if (!raw) return null;
  try {
    const jwk = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!jwk || !jwk.d || !jwk.x || !jwk.y) return null;
    return jwk;
  } catch (_) {
    return null;
  }
}
async function vapidPublicKey(env) {
  const jwk = parseVapid(env);
  if (!jwk) return null;
  return b64uEnc(vapidPublicBytes(jwk));
}

async function hmacSha256(keyBytes, msgBytes) {
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, msgBytes));
}
async function hkdfExtract(salt, ikm) {
  // RFC 5869: PRK = HMAC-Hash(salt, IKM)
  return hmacSha256(salt, ikm);
}
async function hkdfExpand(prk, info, len) {
  let t = new Uint8Array(0);
  const out = new Uint8Array(len);
  let pos = 0;
  let i = 1;
  while (pos < len) {
    const data = new Uint8Array(t.length + info.length + 1);
    data.set(t, 0);
    data.set(info, t.length);
    data[t.length + info.length] = i;
    t = new Uint8Array(await hmacSha256(prk, data));
    const n = Math.min(t.length, len - pos);
    out.set(t.subarray(0, n), pos);
    pos += n;
    i++;
  }
  return out;
}

// RFC 8291 aes128gcm 加密
async function encryptPushPayload(plaintext, p256dhB64, authB64) {
  const te = new TextEncoder();
  const clientPub = b64uDec(p256dhB64);
  const authSecret = b64uDec(authB64);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPubRaw = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const clientKey = await crypto.subtle.importKey("raw", clientPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: clientKey }, eph.privateKey, 256));

  const prkKey = await hkdfExtract(authSecret, shared);
  const info = new Uint8Array(te.encode("WebPush: info\u0000").length + clientPub.length + asPubRaw.length);
  let o = 0;
  info.set(te.encode("WebPush: info\u0000"), o); o += te.encode("WebPush: info\u0000").length;
  info.set(clientPub, o); o += clientPub.length;
  info.set(asPubRaw, o);
  const ikm = await hkdfExpand(prkKey, info, 32);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, te.encode("Content-Encoding: aes128gcm\u0000"), 16);
  const nonce = await hkdfExpand(prk, te.encode("Content-Encoding: nonce\u0000"), 12);

  const plain = te.encode(plaintext);
  const data = new Uint8Array(plain.length + 1);
  data.set(plain, 0);
  data[plain.length] = 2; // 最后一条记录的分隔符
  const ckey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, ckey, data));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096);
  const body = new Uint8Array(16 + 4 + 1 + 65 + ct.length);
  let p = 0;
  body.set(salt, p); p += 16;
  body.set(rs, p); p += 4;
  body[p++] = 65;
  body.set(asPubRaw, p); p += 65;
  body.set(ct, p);
  return body;
}

async function vapidAuthHeader(endpoint, jwk, audCache) {
  const te = new TextEncoder();
  const aud = new URL(endpoint).origin;
  let cached = audCache.get(aud);
  const now = Math.floor(Date.now() / 1000);
  if (!cached || cached.exp - 300 < now) {
    const header = b64uEnc(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
    const payload = b64uEnc(
      te.encode(JSON.stringify({ aud, exp: now + 12 * 3600, sub: "mailto:admin@yingxia.cc.cd" }))
    );
    const input = header + "." + payload;
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d, ext: true },
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"]
    );
    const sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te.encode(input)));
    cached = { token: input + "." + b64uEnc(sig), exp: now + 12 * 3600 };
    audCache.set(aud, cached);
  }
  const k = b64uEnc(vapidPublicBytes(jwk));
  return `vapid t=${cached.token}, k=${k}`;
}

async function sendWebPush(sub, payload, jwk, audCache) {
  const body = await encryptPushPayload(payload, sub.keys.p256dh, sub.keys.auth);
  const authorization = await vapidAuthHeader(sub.endpoint, jwk, audCache);
  return fetch(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: authorization,
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      "Content-Length": String(body.length),
      TTL: "86400",
      Urgency: "normal",
    },
    body,
  });
}

/* ============================ 同步合并 ============================ */
function timeOf(kind, it) {
  return kind === "fav" ? Number(it && it.addedAt) || 0 : Number(it && it.updatedAt) || 0;
}

function mergeCollection(kind, storedItems, storedTs, storedTomb, incItems, incTs, incTomb, limit) {
  const outMap = new Map();
  const tsMap = Object.assign({}, storedTs || {});
  const tomb = Object.assign({}, storedTomb || {});

  for (const it of Array.isArray(storedItems) ? storedItems : []) {
    if (!it || !it.key || it.private) continue;
    const ts = Math.max(timeOf(kind, it), Number(tsMap[it.key]) || 0);
    outMap.set(it.key, { item: it, ts });
  }
  for (const [k, v] of Object.entries(incTomb && typeof incTomb === "object" ? incTomb : {})) {
    const t = Number(v) || 0;
    if (t > (Number(tomb[k]) || 0)) tomb[k] = t;
  }
  const incList = Array.isArray(incItems) ? incItems : [];
  for (const it of incList) {
    if (!it || !it.key || it.private) continue;
    const ts = Math.max(timeOf(kind, it), Number(incTs && incTs[it.key]) || 0);
    const cur = outMap.get(it.key);
    if (!cur || ts >= cur.ts) outMap.set(it.key, { item: it, ts });
    tsMap[it.key] = Math.max(Number(tsMap[it.key]) || 0, ts);
  }
  for (const [it, v] of [...outMap.entries()]) {
    const dead = Number(tomb[it]) || 0;
    if (dead && dead >= v.ts) {
      outMap.delete(it);
      delete tsMap[it];
    }
  }
  const cutoff = Date.now() - 30 * 864e5;
  for (const k of Object.keys(tomb)) {
    if ((Number(tomb[k]) || 0) < cutoff || outMap.has(k)) delete tomb[k];
  }
  for (const k of Object.keys(tsMap)) {
    if (!outMap.has(k)) delete tsMap[k];
  }
  let items = [...outMap.values()].map((x) => x.item);
  items.sort((a, b) => timeOf(kind, b) - timeOf(kind, a));
  if (items.length > limit) {
    const keep = new Set(items.slice(0, limit).map((x) => x.key));
    items = items.slice(0, limit);
    for (const k of Object.keys(tsMap)) if (!keep.has(k)) delete tsMap[k];
  }
  return { items, ts: tsMap, tomb };
}

function emptyDoc() {
  return {
    rev: 0,
    favorites: [],
    history: [],
    hiddenVods: [],
    bookmarks: [],
    favTs: {},
    histTs: {},
    hiddenTs: {},
    marksTs: {},
    favTomb: {},
    histTomb: {},
    hiddenTomb: {},
    marksTomb: {},
    updatedAt: 0,
  };
}

function mergeDoc(stored, inc) {
  const doc = stored || emptyDoc();
  const fav = mergeCollection("fav", doc.favorites, doc.favTs, doc.favTomb, inc.favorites, inc.favTs, inc.favTomb, 500);
  const hist = mergeCollection("hist", doc.history, doc.histTs, doc.histTomb, inc.history, inc.histTs, inc.histTomb, 300);
  const hidden = mergeCollection("hidden", doc.hiddenVods, doc.hiddenTs, doc.hiddenTomb, inc.hiddenVods, inc.hiddenTs, inc.hiddenTomb, 500);
  const marks = mergeCollection("marks", doc.bookmarks, doc.marksTs, doc.marksTomb, inc.bookmarks, inc.marksTs, inc.marksTomb, 300);
  return {
    rev: (doc.rev || 0) + 1,
    favorites: fav.items,
    history: hist.items,
    hiddenVods: hidden.items,
    bookmarks: marks.items,
    favTs: fav.ts,
    histTs: hist.ts,
    hiddenTs: hidden.ts,
    marksTs: marks.ts,
    favTomb: fav.tomb,
    histTomb: hist.tomb,
    hiddenTomb: hidden.tomb,
    marksTomb: marks.tomb,
    updatedAt: Date.now(),
  };
}

/* ============================ Worker 入口 ============================ */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let path = url.pathname;
    if (path === "/watch-api" || path.startsWith("/watch-api/")) {
      path = path.slice("/watch-api".length) || "/";
    }
    if (path === "/" || path === "/health") {
      return json({ ok: true, service: "cinevault-watch", features: ["watch", "sync", "push", "remote"] });
    }

    // ---- 跨端同步 ----
    const sm = path.match(/^\/sync\/([A-Za-z0-9]{6,12})$/);
    if (sm) {
      const code = sm[1].toUpperCase();
      const id = env.SYNC.idFromName("code:" + code);
      const dobj = env.SYNC.get(id);
      if (request.method === "GET") {
        return dobj.fetch(new Request("https://do.internal/sync", { method: "GET" }));
      }
      if (request.method === "POST") {
        const txt = await request.text();
        if (txt.length > 600000) return json({ error: "payload too large" }, 413);
        return dobj.fetch(
          new Request("https://do.internal/sync", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: txt,
          })
        );
      }
      return json({ error: "method not allowed" }, 405);
    }

    // ---- Web Push ----
    if (path === "/push/key") {
      if (request.method !== "GET") return json({ error: "method not allowed" }, 405);
      const pub = await vapidPublicKey(env);
      if (!pub) return json({ error: "push not configured" }, 503);
      return json({ publicKey: pub });
    }
    if (path === "/push/subscribe" || path === "/push/unsubscribe" || path === "/push/notify") {
      if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
      let data;
      try {
        data = await request.json();
      } catch (_) {
        return json({ error: "bad json" }, 400);
      }
      const code = String((data && data.code) || "").toUpperCase();
      if (!CODE_RE.test(code)) return json({ error: "bad code" }, 400);
      if (path === "/push/subscribe") {
        const sub = data.subscription || {};
        if (!sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
          return json({ error: "bad subscription" }, 400);
        }
        if (!isAllowedPushEndpoint(sub.endpoint)) {
          return json({ error: "disallowed push endpoint" }, 400);
        }
        data.subscription = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
        data.deviceId = String(data.deviceId || "").slice(0, 64);
      } else if (path === "/push/unsubscribe") {
        if (!data.endpoint) return json({ error: "bad endpoint" }, 400);
      } else {
        if (data.url != null && !isAllowedNotifyUrl(String(data.url))) {
          return json({ error: "bad notify url" }, 400);
        }
        data.title = String(data.title || "幕境 LUMIÈRE").slice(0, 80);
        data.body = String(data.body || "").slice(0, 300);
        data.url = String(data.url || "/").trim().slice(0, 500) || "/";
        data.tag = String(data.tag || "cv").slice(0, 40);
        data.exclude = String(data.exclude || "").slice(0, 64);
      }
      const id = env.SYNC.idFromName("code:" + code);
      return env.SYNC.get(id).fetch(
        new Request("https://do.internal" + path, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(data),
        })
      );
    }

    // ---- 手机扫码遥控房间（最多 4 端互联） ----
    const rm = path.match(/^\/remote\/([A-Za-z0-9]{6})\/ws$/);
    if (rm) {
      if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
        return new Response("Expected WebSocket", { status: 426 });
      }
      const id = env.ROOMS.idFromName("remote:" + rm[1].toUpperCase());
      return env.ROOMS.get(id).fetch(request);
    }

    // ---- 一起看房间 ----
    const m = path.match(/^\/room\/([A-Za-z0-9]{6})\/ws$/);
    if (!m) return new Response("Not Found", { status: 404 });
    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const id = env.ROOMS.idFromName(m[1].toUpperCase());
    return env.ROOMS.get(id).fetch(request);
  },
};

/* ============================ 放映厅房间 DO ============================ */
export class Room {
  constructor(state, env) {
    this.state = state;
    this.sockets = [];
    this.lastActivity = Date.now();
  }

  async alarm() {
    if (Date.now() - this.lastActivity < ROOM_WINDOW_SECONDS * 1000) return;
    for (const ws of this.sockets.slice()) {
      try {
        ws.close(4002, "room expired");
      } catch (_) {}
    }
    this.sockets = [];
  }

  touchActivity() {
    this.lastActivity = Date.now();
    try {
      this.state.storage.setAlarm(this.lastActivity + ROOM_WINDOW_SECONDS * 1000).catch(() => {});
    } catch (_) {}
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    const isRemote = new URL(request.url).pathname.includes("/remote/");
    const maxPeers = isRemote ? 4 : MAX_PEERS;

    if (this.sockets.length >= maxPeers) {
      server.accept();
      server.send(JSON.stringify({ type: "sys", event: "full" }));
      server.close(4001, "room full");
      return new Response(null, { status: 101, webSocket: client });
    }

    server.accept();
    const slot = this.sockets.length + 1;
    this.sockets.push(server);
    this.touchActivity();

    const send = (ws, obj) => {
      try {
        ws.send(JSON.stringify(obj));
      } catch (_) {}
    };
    const broadcast = (obj, except) => {
      for (const ws of this.sockets) {
        if (ws !== except) send(ws, obj);
      }
    };

    send(server, { type: "sys", event: "welcome", slot, peers: this.sockets.length - 1 });
    broadcast({ type: "sys", event: "peer-joined", slot }, server);

    server.addEventListener("message", (ev) => {
      if (typeof ev.data !== "string" || ev.data.length > MAX_WS_BYTES) {
        send(server, { type: "sys", event: "payload-too-large" });
        return;
      }
      this.touchActivity();
      let data;
      try {
        data = JSON.parse(ev.data);
      } catch (_) {
        return;
      }
      if (!data || typeof data !== "object") return;
      if (data.type === "ping") {
        send(server, { type: "pong", t: Date.now() });
        return;
      }
      // 同步 / 聊天 / WebRTC 信令统一转发给房间里的另一位
      data.from = slot;
      data.ts = Date.now();
      broadcast(data, server);
    });

    const cleanup = () => {
      const i = this.sockets.indexOf(server);
      if (i >= 0) this.sockets.splice(i, 1);
      broadcast({ type: "sys", event: "peer-left", slot });
    };
    server.addEventListener("close", cleanup);
    server.addEventListener("error", cleanup);

    return new Response(null, { status: 101, webSocket: client });
  }
}

/* ============================ 同步 + 推送存储 DO ============================ */
export class SyncBox {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this._audCache = new Map();
  }

  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path === "/sync") {
        if (request.method === "GET") {
          const doc = (await this.state.storage.get("doc")) || emptyDoc();
          return json({ ok: true, ...doc });
        }
        if (request.method === "POST") {
          let body;
          try {
            body = await request.json();
          } catch (_) {
            return json({ error: "bad json" }, 400);
          }
          if (!body || typeof body !== "object") return json({ error: "bad body" }, 400);
          const stored = (await this.state.storage.get("doc")) || emptyDoc();
          const doc = mergeDoc(stored, body);
          await this.state.storage.put("doc", doc);
          return json({ ok: true, ...doc });
        }
        return json({ error: "method not allowed" }, 405);
      }

      if (path === "/push/subscribe") {
        const data = await request.json();
        let subs = (await this.state.storage.get("subs")) || [];
        if (!Array.isArray(subs)) subs = [];
        subs = subs.filter((s) => s && s.endpoint !== data.subscription.endpoint);
        subs.push({
          endpoint: data.subscription.endpoint,
          keys: data.subscription.keys,
          deviceId: data.deviceId || "",
          at: Date.now(),
        });
        if (subs.length > 40) subs = subs.slice(subs.length - 40);
        await this.state.storage.put("subs", subs);
        return json({ ok: true, count: subs.length });
      }

      if (path === "/push/unsubscribe") {
        const data = await request.json();
        let subs = (await this.state.storage.get("subs")) || [];
        subs = subs.filter((s) => s && s.endpoint !== data.endpoint);
        await this.state.storage.put("subs", subs);
        return json({ ok: true, count: subs.length });
      }

      if (path === "/push/notify") {
        const data = await request.json();
        const jwk = parseVapid(this.env);
        if (!jwk) return json({ error: "push not configured" }, 503);
        let subs = (await this.state.storage.get("subs")) || [];
        if (!Array.isArray(subs) || subs.length === 0) return json({ ok: true, sent: 0, removed: 0, total: 0 });
        const payload = JSON.stringify({
          title: data.title,
          body: data.body,
          url: data.url || "/",
          tag: data.tag || "cv",
          ts: Date.now(),
        });
        const alive = [];
        let sent = 0;
        let removed = 0;
        for (const s of subs) {
          if (!s || !s.endpoint || !s.keys || !isAllowedPushEndpoint(s.endpoint)) {
            removed++;
            continue;
          }
          if (data.exclude && s.deviceId && s.deviceId === data.exclude) {
            alive.push(s);
            continue;
          }
          try {
            const res = await sendWebPush(s, payload, jwk, this._audCache);
            if (res.status === 404 || res.status === 410) {
              removed++;
              continue;
            }
            if (res.ok) sent++;
            alive.push(s);
          } catch (_) {
            alive.push(s);
          }
        }
        if (removed > 0) await this.state.storage.put("subs", alive);
        return json({ ok: true, sent, removed, total: alive.length });
      }

      return json({ error: "not found" }, 404);
    } catch (e) {
      return json({ error: "internal", message: String((e && e.message) || e).slice(0, 200) }, 500);
    }
  }
}