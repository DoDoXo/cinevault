// 幕境 LUMIÈRE ·「一起看」放映厅房间服务
// Cloudflare Worker + Durable Object（免费版 SQLite 存储的 DO 即可）
// 每个房间最多 2 个 WebSocket 连接（1 位房主 + 1 位朋友），只做消息转发：
//   - sync   播放状态同步（进度 / 暂停 / 路由）
//   - chat   文字聊天
//   - rtc-*  WebRTC 语音信令（offer / answer / ice），语音本身为点对点直连
// 服务端不解析、不存储任何消息内容。

const ROOM_WINDOW_SECONDS = 60 * 60 * 6;
const MAX_PEERS = 2;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // 既支持 workers.dev 根路径，也支持挂在主站同源路由 yingxia.cc.cd/watch-api/* 下
    let path = url.pathname;
    if (path === "/watch-api" || path.startsWith("/watch-api/")) {
      path = path.slice("/watch-api".length) || "/";
    }
    if (path === "/" || path === "/health") {
      return new Response(JSON.stringify({ ok: true, service: "cinevault-watch" }), {
        headers: { "content-type": "application/json; charset=utf-8" },
      });
    }
    const m = path.match(/^\/room\/([A-Z0-9]{6})\/ws$/);
    if (!m) return new Response("Not Found", { status: 404 });
    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const id = env.ROOMS.idFromName(m[1]);
    return env.ROOMS.get(id).fetch(request);
  },
};

export class Room {
  constructor(state, env) {
    this.state = state;
    this.sockets = [];
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    if (this.sockets.length >= MAX_PEERS) {
      server.accept();
      server.send(JSON.stringify({ type: "sys", event: "full" }));
      server.close(4001, "room full");
      return new Response(null, { status: 101, webSocket: client });
    }

    server.accept();
    const slot = this.sockets.length === 0 ? 1 : 2; // 1 = 房主（先到），2 = 朋友（后到）
    this.sockets.push(server);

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