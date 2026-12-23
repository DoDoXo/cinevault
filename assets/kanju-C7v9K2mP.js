/**
 * Adapter for 看剧AI (kanju.ai) `/v1` API with pure-JS HMAC-SHA256 signing,
 * Capacitor native HTTP transport, custom CORS proxy support, and lazy per-line ticket resolution.
 */

const KANJU_HOST = "kanju.ai";
const KANJU_BASE = "https://kanju.ai";
const DEFAULT_CF_PROXY = "https://cinevault-proxy.lidodoxoxo.workers.dev/?url={url}";
const PRIMARY_PROXY = "https://yingxia.cc.cd/api/proxy?url={url}";
const PAGES_PROXY = "https://cinevault-app.pages.dev/api/proxy?url={url}";
const SIGN_KEY = "557d0e4ae929f438da6bd84412374e6086b8af09b3fed54bf22601d5bf8c54a0";
const PROTO_VER = "2026-07-05.library-v2.playback-v1";
const CLIENT_NAME = "dianyingtiantang-frontend";
const CLIENT_VER = "1.0.0";
const BROWSER_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

const KIND_TO_TYPE = {
  movie: "电影",
  tv: "连续剧",
  series: "连续剧",
  drama: "连续剧",
  anime: "动漫",
  variety: "综艺",
  documentary: "纪录片"
};

const TYPE_TO_KIND = {
  "1": "movie",
  "2": "tv",
  "3": "variety",
  "4": "anime",
  "5": "documentary",
  "电影": "movie",
  "连续剧": "tv",
  "综艺": "variety",
  "动漫": "anime",
  "纪录片": "documentary"
};

const SHA_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function rotr(x, n) {
  return (x >>> n) | (x << (32 - n));
}

function sha256Bytes(data) {
  const len = data.length;
  const bitLen = len * 8;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(data);
  buf[len] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);
  const W = new Uint32Array(64);

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA_K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, H[i], false);
  return out;
}

const enc = new TextEncoder();
const KEY_BYTES = enc.encode(SIGN_KEY);
const IPAD = new Uint8Array(64).map((_, i) => (KEY_BYTES[i] || 0) ^ 0x36);
const OPAD = new Uint8Array(64).map((_, i) => (KEY_BYTES[i] || 0) ^ 0x5c);

function hmacSha256Hex(msg) {
  const msgBytes = enc.encode(msg);
  const inner = new Uint8Array(64 + msgBytes.length);
  inner.set(IPAD);
  inner.set(msgBytes, 64);
  const innerHash = sha256Bytes(inner);
  const outer = new Uint8Array(64 + 32);
  outer.set(OPAD);
  outer.set(innerHash, 64);
  return Array.from(sha256Bytes(outer), b => b.toString(16).padStart(2, "0")).join("");
}

function randomNonceHex() {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

let sessionCookie = "";
let sessionReady = false;
let sessionPromise = null;
const resolvedCache = new Map();
const resolveInflight = new Map();
let cooldownUntil = 0;

function readSettings() {
  try {
    const raw = localStorage.getItem("cv.settings.v1");
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function isNative() {
  try {
    return !!window.Capacitor?.isNativePlatform?.();
  } catch {
    return false;
  }
}

function isDesktop() {
  try {
    return !!window.cinevaultDesktop?.isDesktop;
  } catch {
    return false;
  }
}

function isLocalhost() {
  try {
    const h = location.hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "[::1]";
  } catch {
    return false;
  }
}

function getProxyCandidates() {
  const list = [];
  try {
    if (typeof location !== "undefined" && /(\.pages\.dev|^yingxia\.cc\.cd)$/i.test(location.hostname)) {
      list.push("/api/proxy?url={url}");
    }
  } catch {}
  list.push(PRIMARY_PROXY);
  list.push(PAGES_PROXY);
  const p = String(readSettings().corsProxy || "").trim();
  if (p && !/proxy\.cors\.dev/i.test(p) && !list.includes(p)) list.push(p);
  if (!list.includes(DEFAULT_CF_PROXY)) list.push(DEFAULT_CF_PROXY);
  return list;
}

function getEffectiveProxy() {
  return getProxyCandidates()[0];
}

function formatProxyUrl(proxyBase, targetUrl) {
  return proxyBase.includes("{url}")
    ? proxyBase.replace("{url}", encodeURIComponent(targetUrl))
    : proxyBase.replace(/\/+$/, "") + "/" + targetUrl;
}

export function isKanjuAvailable() {
  return true;
}

function buildSignedHeaders(method, pathQuery, hasBody) {
  const ts = String(Date.now());
  const nonce = randomNonceHex();
  const sig = hmacSha256Hex(`${method}\n${pathQuery}\n${ts}\n${nonce}`);
  const headers = {
    "X-AI-Movie-Site-Host": KANJU_HOST,
    "x-ai-movie-timestamp": ts,
    "x-ai-movie-nonce": nonce,
    "x-ai-movie-signature": sig,
    "x-ai-movie-client-name": CLIENT_NAME,
    "x-ai-movie-client-version": CLIENT_VER,
    "x-ai-movie-protocol-version": PROTO_VER,
    "Accept": "application/json"
  };
  if (hasBody) headers["Content-Type"] = "application/json";
  return headers;
}

function captureSessionCookie(headers) {
  if (!headers) return;
  const raw = typeof headers.get === "function"
    ? (headers.get("x-cv-set-cookie") || headers.get("set-cookie"))
    : (headers["x-cv-set-cookie"] || headers["set-cookie"] || headers["Set-Cookie"]);
  if (!raw) return;
  const text = Array.isArray(raw) ? raw.join("; ") : String(raw);
  const m = /ai_movie_session=([^;\s,]+)/g;
  let match, val = "";
  while ((match = m.exec(text)) !== null) {
    if (match[1]) val = match[1];
  }
  if (val) sessionCookie = `ai_movie_session=${val}`;
}

let capHttpUnavailable = false;

async function kanjuRequest(method, pathQuery, body, timeoutMs = 8000) {
  const upperMethod = method.toUpperCase();
  const hasBody = body !== undefined;
  const headers = buildSignedHeaders(upperMethod, pathQuery, hasBody);

  if (isNative()) {
    const nativeHeaders = { ...headers, Origin: KANJU_BASE, Referer: KANJU_BASE + "/", "User-Agent": BROWSER_UA };
    if (sessionCookie) nativeHeaders.Cookie = sessionCookie;

    const nu = window.Capacitor?.Plugins?.NativeUi;
    if (typeof nu?.httpRequest === "function") {
      try {
        const res = await nu.httpRequest({
          method: upperMethod,
          url: KANJU_BASE + pathQuery,
          headers: nativeHeaders,
          data: hasBody ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined,
          timeout: timeoutMs
        });
        captureSessionCookie(res.headers);
        const data = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
        if (res.status === 429) {
          cooldownUntil = Date.now() + Number(data?.error?.retry_after_ms || 10000);
          throw new Error("看剧AI 请求过快，请 10 秒后再试");
        }
        if (res.status >= 400) throw new Error(data?.error?.message || `HTTP ${res.status}`);
        return data;
      } catch (err) {
        if (!/not implemented|unimplemented/i.test(String(err?.message || ""))) throw err;
      }
    }

    const ch = !capHttpUnavailable && window.Capacitor?.isPluginAvailable?.("CapacitorHttp") !== false
      ? window.Capacitor?.Plugins?.CapacitorHttp
      : null;
    if (ch?.request) {
      try {
        const res = await ch.request({
          method: upperMethod,
          url: KANJU_BASE + pathQuery,
          headers: nativeHeaders,
          data: body,
          connectTimeout: timeoutMs,
          readTimeout: timeoutMs
        });
        captureSessionCookie(res.headers);
        const data = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
        if (res.status === 429) {
          cooldownUntil = Date.now() + Number(data?.error?.retry_after_ms || 10000);
          throw new Error("看剧AI 请求过快，请 10 秒后再试");
        }
        if (res.status >= 400) throw new Error(data?.error?.message || `HTTP ${res.status}`);
        return data;
      } catch (err) {
        if (/not implemented|unimplemented/i.test(String(err?.message || ""))) {
          capHttpUnavailable = true;
        } else {
          throw err;
        }
      }
    }
  }

  const reqHeaders = { ...headers };
  const customRaw = String(readSettings().corsProxy || "").trim();
  const hasCustomNonCorsDev = Boolean(customRaw && !/proxy\.cors\.dev/i.test(customRaw));
  const candidates = [];
  if (isDesktop()) candidates.push(KANJU_BASE + pathQuery);
  else if (isLocalhost() && !hasCustomNonCorsDev) candidates.push("/__kanju" + pathQuery);
  else {
    for (const px of getProxyCandidates()) candidates.push(formatProxyUrl(px, KANJU_BASE + pathQuery));
    if (sessionCookie) reqHeaders["x-cv-cookie"] = sessionCookie;
  }

  let lastErr = null;
  for (const targetUrl of candidates) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const init = {
        method: upperMethod,
        headers: reqHeaders,
        signal: ctrl.signal
      };
      if (hasBody) init.body = typeof body === "string" ? body : JSON.stringify(body);
      const res = await fetch(targetUrl, init);
      captureSessionCookie(res.headers);
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch {}
      if (res.status === 404 && isLocalhost() && !hasCustomNonCorsDev) {
        throw new Error("本地预览未启用代理或需在 App 端使用看剧AI");
      }
      if (res.status === 429) {
        cooldownUntil = Date.now() + Number(json?.error?.retry_after_ms || 10000);
        throw new Error("看剧AI 解析频率受限，请 10 秒后再试");
      }
      if (!res.ok) throw new Error(json?.error?.message || `HTTP ${res.status}`);
      if (json === null) throw new Error("看剧AI 返回格式异常");
      return json;
    } catch (err) {
      lastErr = err?.name === "AbortError" ? new Error("看剧AI 请求超时") : err;
      if (/429|受限/.test(String(lastErr?.message || ""))) throw lastErr;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr || new Error("看剧AI 请求失败");
}

async function ensureSession(force = false) {
  if (sessionReady && !force) return true;
  if (sessionPromise && !force) return sessionPromise;
  sessionPromise = kanjuRequest("POST", "/v1/users/anonymous", {}, 7000)
    .then(() => {
      sessionReady = true;
      return true;
    })
    .finally(() => {
      sessionPromise = null;
    });
  return sessionPromise;
}

function mapCard(card, site) {
  const kind = String(card.content_kind || "").toLowerCase();
  const typeName = kind === "shortdrama" ? "" : KIND_TO_TYPE[kind] || (Array.isArray(card.genres) && card.genres[0]) || "影视";
  const has4k = Array.isArray(card.playback_groups) && card.playback_groups.some(g => /4k/i.test(String(g.label || g.id || "")));
  return {
    siteId: site.id,
    siteName: site.name,
    vodId: String(card.id || ""),
    name: String(card.title || "").trim(),
    pic: String(card.poster_url || ""),
    remarks: String(card.remarks || (has4k ? "4K 官方" : "")),
    year: card.year ? String(card.year) : "",
    area: String(card.area || ""),
    lang: String(card.language || ""),
    actor: Array.isArray(card.actors) ? card.actors.slice(0, 12).join(",") : "",
    director: Array.isArray(card.directors) ? card.directors.slice(0, 6).join(",") : "",
    content: String(card.description || card.summary || ""),
    score: card.heat_value ? String((Math.min(9.9, 6 + Number(card.heat_value) / 25)).toFixed(1)) : "",
    typeName
  };
}

export function kanjuCategories() {
  return [
    { id: "1", pid: "0", name: "电影" },
    { id: "2", pid: "0", name: "连续剧" },
    { id: "3", pid: "0", name: "综艺" },
    { id: "4", pid: "0", name: "动漫" },
    { id: "5", pid: "0", name: "纪录片" }
  ];
}

export async function kanjuList(site, opts = {}) {
  if (!isKanjuAvailable()) return [];
  if (opts.typeId && /^(6|短剧)$/.test(String(opts.typeId).trim())) return [];
  const params = new URLSearchParams();
  params.set("page", String(opts.page || 1));
  params.set("limit", String(opts.limit || 24));
  if (opts.q) params.set("q", String(opts.q).trim());
  if (opts.typeId && TYPE_TO_KIND[String(opts.typeId)]) params.set("kind", TYPE_TO_KIND[String(opts.typeId)]);
  if (opts.year) params.set("year", String(opts.year).trim());
  if (opts.area) params.set("area", String(opts.area).trim());
  if (opts.genre) params.set("genre", String(opts.genre).trim());

  const json = await kanjuRequest("GET", `/v1/browse/catalog?${params.toString()}`, undefined, opts.timeout || 5500);
  const cards = Array.isArray(json?.cards) ? json.cards : [];
  const kept = cards.filter(c => {
    const kind = String(c?.content_kind || "").toLowerCase();
    const genres = Array.isArray(c?.genres) ? c.genres.join(" ") : "";
    if (/shortdrama|短剧|爽剧|漫剧/i.test(kind + " " + genres)) return false;
    return true;
  });
  return kept.map(c => mapCard(c, site)).filter(v => v.name && v.vodId && v.typeName !== "短剧");
}

function ticketOfOption(o) {
  if (o.resolve_ticket) return String(o.resolve_ticket).trim();
  const u = String(o.url || "").trim();
  return u.startsWith("resolve://") ? u.slice("resolve://".length) : "";
}

const BLURRY_LINE_RE = /hongniu|ffzy|lzi|lzzy|jszy|bfzy|guangsu|subo|jisu|huohu|wujin|xigua|yyzy|1080zyk|ruyi|ukzy|dytt|xinlang|haohua|maotai|douban|iqiyi|jinying|bdzy|sdzy|无水印|电影天堂|西瓜|暴风|如意|新浪|豪华|豆瓣|茅台|U酷|爱奇艺|红牛|非凡|量子|极速|光速|素博|火狐|无尽|金鹰/i;

function lineRank(o) {
  const pid = String(o.provider_id || "");
  const lbl = String(o.label || o.name || "");
  const txt = `${pid} ${lbl}`;
  let s = 0;
  // 4K highest priority
  if (/4k|2160/i.test(txt)) s += 1400;
  // Uncompressed high-bitrate official MP4 streams (官方Z / 官方S / 官方B / ixigua / bytevod-lv2)
  // Rank above bytevod-cloudflare 1080P HLS (~1.15-1.8 Mbps re-encoded)
  const isCf = /cloudflare|海外-官方c/i.test(txt);
  const isOfficial = /官方|bytevod|bytedance|ixigua|lv2|volc/i.test(txt);
  if (isOfficial && !isCf) s += 920;
  else if (isCf) s += 380;
  if (/1080/i.test(txt)) s += 200;
  if (ticketOfOption(o)) s += 60;
  // Penalize any remaining low-bitrate / cropped third-party fallback
  if (BLURRY_LINE_RE.test(txt)) s -= 400;
  return s;
}

function formatLineName(o, idx) {
  const rawLabel = String(o.label || o.provider_id || `线路${idx + 1}`).trim();
  const pid = String(o.provider_id || "");
  if (/4k/i.test(rawLabel)) return rawLabel;
  if (/1080/i.test(rawLabel)) return /cloudflare|海外-官方c/i.test(rawLabel + pid) ? rawLabel : `${rawLabel} · 原画直连`;
  if (/bytevod-cloudflare/i.test(pid) || /海外-官方/i.test(rawLabel)) return `${rawLabel} · 1080P`;
  if (/官方|bytevod|ixigua/i.test(rawLabel + pid)) return `${rawLabel} · 1080P 原画`;
  return rawLabel;
}

export async function kanjuDetail(site, vodId) {
  const detail = await kanjuRequest(
    "GET",
    `/v1/catalog/${encodeURIComponent(vodId)}?episodes_limit=200&episodes_page=1`,
    undefined,
    8000
  );
  if (!detail?.title) return null;

  const eps = Array.isArray(detail.episodes) ? detail.episodes : [];
  if (!eps.length) return { ...mapCard(detail, site), lines: [] };

  const ep0 = eps[0];
  let options = [];
  if (ep0?.token) {
    const pb = await kanjuRequest("GET", `/v1/playback/episodes/${encodeURIComponent(ep0.token)}`, undefined, 8000);
    options = Array.isArray(pb?.line_options) ? pb.line_options : [];
  }

  const usableAll = options
    .filter(o => {
      const u = String(o.url || "").trim();
      if (/^Dong-/i.test(u)) return false;
      const txt = `${o.provider_id || ""} ${o.label || o.name || ""}`;
      if (BLURRY_LINE_RE.test(txt)) return false;
      return Boolean(ticketOfOption(o) || /^https?:\/\//i.test(u));
    })
    .sort((a, b) => lineRank(b) - lineRank(a));

  const hiOnly = usableAll.filter(o => lineRank(o) > 0);
  const usable = hiOnly.length ? hiOnly : usableAll;

  const lines = usable.map((o, lineIdx) => {
    const pId = String(o.provider_id || "");
    const lb = String(o.label || "");
    const tk0 = ticketOfOption(o);
    const url0 = tk0 ? `kanju://ticket/${encodeURIComponent(tk0)}` : String(o.url || "").trim();

    const lineEps = eps.map((ep, epIdx) => {
      const epName = String(ep.title || ep.name || `第 ${epIdx + 1} 集`);
      if (epIdx === 0) return { name: epName, url: url0 };
      const epToken = String(ep.token || ep.id || "");
      return {
        name: epName,
        url: `kanju://ep/${encodeURIComponent(epToken)}/${encodeURIComponent(pId)}/${encodeURIComponent(lb)}`
      };
    }).filter(e => e.url && !e.url.endsWith("//"));

    return {
      name: formatLineName(o, lineIdx),
      episodes: lineEps
    };
  }).filter(l => l.episodes.length > 0);

  return {
    ...mapCard(detail, site),
    content: String(detail.description || detail.summary || ""),
    lines
  };
}

async function resolveTicket(ticket) {
  if (Date.now() < cooldownUntil) {
    const waitS = Math.max(1, Math.ceil((cooldownUntil - Date.now()) / 1000));
    throw new Error(`看剧AI 解析冷却中，请 ${waitS} 秒后重试`);
  }
  await ensureSession(false);
  let res;
  try {
    res = await kanjuRequest("POST", "/v1/playback/resolve-line?view=compact", { ticket }, 9000);
  } catch (err) {
    if (/401|session|auth|unauthorized/i.test(String(err?.message || ""))) {
      sessionReady = false;
      await ensureSession(true);
      res = await kanjuRequest("POST", "/v1/playback/resolve-line?view=compact", { ticket }, 9000);
    } else {
      throw err;
    }
  }
  let url = String(res?.url || res?.line?.url || res?.stream?.url || res?.data?.url || "").trim();
  if (!/^https?:\/\//i.test(url)) throw new Error("看剧AI 未返回有效的视频地址");
  const isHls = res?.url_kind === "hls" || /\.m3u8(\?|#|$)/i.test(url) || /\/m3u8\//i.test(url);
  if (!isHls && !isDesktop()) {
    // Disguised MP4 (e.g. bytevod-lv2 returning image/jpeg) needs proper video/mp4 Content-Type for iOS Safari & Android WebView
    const px = getEffectiveProxy();
    url = px.includes("{url}") ? `${px.split("?")[0]}?mime=mp4&url=${encodeURIComponent(url)}` : url;
  }
  return { url, isHls };
}

export async function resolveKanjuUrl(rawUrl) {
  const key = String(rawUrl || "").trim();
  if (!key.startsWith("kanju://")) return { url: key, isHls: /\.m3u8(\?|#|$)/i.test(key) };

  const cached = resolvedCache.get(key);
  if (cached && Date.now() - cached.at < 8 * 60 * 1000) return cached.data;

  const inflight = resolveInflight.get(key);
  if (inflight) return inflight;

  const job = (async () => {
    let out;
    if (key.startsWith("kanju://ticket/")) {
      const ticket = decodeURIComponent(key.slice("kanju://ticket/".length));
      out = await resolveTicket(ticket);
    } else if (key.startsWith("kanju://ep/")) {
      const parts = key.slice("kanju://ep/".length).split("/");
      const epToken = decodeURIComponent(parts[0] || "");
      const pId = decodeURIComponent(parts[1] || "");
      const lb = decodeURIComponent(parts[2] || "");
      const pb = await kanjuRequest("GET", `/v1/playback/episodes/${encodeURIComponent(epToken)}`, undefined, 8000);
      const opts = Array.isArray(pb?.line_options) ? pb.line_options : [];
      const opt = opts.find(o => String(o.provider_id || "") === pId && String(o.label || "") === lb)
        || opts.find(o => String(o.provider_id || "") === pId)
        || opts.find(o => ticketOfOption(o) || (/^https?:\/\//i.test(String(o.url || "")) && !/^Dong-/i.test(String(o.url || ""))));
      if (!opt) throw new Error("看剧AI 该集未找到对应线路");
      const tk = ticketOfOption(opt);
      out = tk
        ? await resolveTicket(tk)
        : { url: String(opt.url || "").trim(), isHls: opt.url_kind === "hls" || /\.m3u8(\?|#|$)/i.test(String(opt.url || "")) };
    } else {
      throw new Error("不支持的看剧AI 地址格式");
    }
    resolvedCache.set(key, { at: Date.now(), data: out });
    if (resolvedCache.size > 80) {
      const first = resolvedCache.keys().next().value;
      if (first) resolvedCache.delete(first);
    }
    return out;
  })().finally(() => resolveInflight.delete(key));

  resolveInflight.set(key, job);
  return job;
}

export async function kanjuPing(timeoutMs = 6000) {
  const start = Date.now();
  await kanjuRequest("GET", "/v1/browse/catalog?page=1&limit=1", undefined, timeoutMs);
  return Date.now() - start;
}
