import{r as w,L as K,y as P,o as U,n as F}from"./index-LbQbQm_Y.js?v=261";
import{resolveKanjuUrl as __resolveKanjuUrl}from"./kanju-C7v9K2mP.js?v=261";
const Q=[
{re:/4k|2160p?|3840\s*[x×]\s*\d+|4096\s*[x×]\s*\d+|uhd/i,label:"4K",rank:6},
{re:/2k|1440p?|2560\s*[x×]\s*\d+|qhd/i,label:"2K",rank:5},
{re:/原盘|remux|bdmv|bdrip/i,label:"原盘",rank:5},
{re:/蓝光|blu-ray/i,label:"蓝光",rank:4},
{re:/1080(?!\s*[x×]\s*[0-6]\d{2})p?|fhd|full\s*hd|1920\s*[x×]\s*\d+/i,label:"1080P",rank:4},
{re:/720p?|1280\s*[x×]\s*\d+/i,label:"720P",rank:2},
{re:/540p?|960\s*[x×]\s*\d+|1080\s*[x×]\s*[0-6]\d{2}/i,label:"540P",rank:1},
{re:/480p?|360p?|标清|\bsd\b/i,label:"标清",rank:1},
{re:/超清|高清|\bhd\b/i,label:"高清",rank:2}
];
function parseSpecs(e){
const n=String(e||""),s=n.toLowerCase(),t=[];
if(/dolby\s*vision|\bdovi\b|dvh1|dvhe|杜比视界/.test(s))t.push("杜比视界");
if(/hdr10\+|hdr10plus/.test(s))t.push("HDR10+");
else if(/video-range\s*=\s*(pq|hlg)|hdr10?|\bhlg\b|bt\.?2020/.test(s))t.push("HDR");
if(/原盘|remux|bdmv|blu-?ray|蓝光/.test(s))t.push("原盘");
if(/atmos|truehd|dts-?hd|ec-?3|ac-?3|杜比全景声|杜比音效/.test(s))t.push("杜比音效");
if(/hev1|hvc1|hevc|h\.?265|x265/.test(s))t.push("HEVC");
else if(/av01|\bav1\b/.test(s))t.push("AV1");
const fm=/FRAME-RATE\s*=\s*([\d.]+)/i.exec(n);
if((fm&&Number(fm[1])>=49)||/60\s*fps|60帧|高帧率/.test(s))t.push("60fps");
return t}
function M(e){
const n=String(e||"");
if(!n)return null;
const specs=parseSpecs(n);
for(const t of Q)if(t.re.test(n))return{label:t.label,rank:t.rank,specs};
return specs.length?{label:specs[0],rank:4,specs}:null}
function L(e){return!e||e==="标准"||e==="HLS"||e==="MP4"||e==="待探测"||e==="清晰度未知"||e==="单线流"}
function $(e){return L(e)||e==="高清"}
function S(wPx,hPx=0){
const W=Math.round(Number(wPx)||0),H=Math.round(Number(hPx)||0);
if(W<=0&&H<=0)return null;
if(H>0&&W>0){
  if(W>=H){
    return(W>=3800||H>=2100)?"4K":(W>=2500||H>=1400)?"2K":(W>=1900||H>=1060)?"1080P":(W>=1260||H>=700)?"720P":(W>=900||H>=500)?"540P":"标清"}
  return W>=2160?"4K":W>=1440?"2K":W>=1080?"1080P":W>=720?"720P":W>=540?"540P":"标清"}
const n=W||H;
return n>=2000?"4K":n>=1400?"2K":n>=1000?"1080P":n>=700?"720P":n>=500?"540P":n<=360?"标清":`${n}P`}
function R(e,n=""){
if(!e||!/#EXTM3U/i.test(e))return null;
const lines=e.split(/\r?\n/);
let best=null,bestScore=-1;
for(const line of lines){
  if(!/^#EXT-X-STREAM-INF:/i.test(line))continue;
  const rm=/RESOLUTION\s*=\s*(\d{3,4})\s*[x×]\s*(\d{3,4})/i.exec(line);
  const bm=/(?:AVERAGE-)?BANDWIDTH\s*=\s*(\d+)/i.exec(line);
  const wPx=rm?Number(rm[1]):0,hPx=rm?Number(rm[2]):0,bw=bm?Number(bm[1]):0;
  const full1080=(wPx>=1900&&hPx>=1060)||(hPx>=1900&&wPx>=1060),is4k=(wPx>=3800&&hPx>=2100)||(hPx>=3800&&wPx>=2100);
  const sc=(is4k?4e12:full1080?2e12:0)+(wPx*hPx)*1e3+Math.max(wPx,hPx)*1e5+(bw>=100000?bw:0);
  if(sc>bestScore){bestScore=sc;best={w:wPx,h:hPx,bw,line}}}
if(best){
  const label=best.w>0?S(best.w,best.h):null;
  const specs=parseSpecs(best.line+" "+n);
  if(best.w>0&&best.h>0){const dim=`${best.w}×${best.h}`;if(!specs.includes(dim))specs.unshift(dim)}
  const validBw=best.bw>=100000?best.bw:0;
  const mbps=validBw>0?`${(validBw/1e6).toFixed(1)}M`:"";
  if(label||specs.length||mbps){
    return{label:label||(validBw>=12e6?"4K":validBw>=45e5?"1080P":validBw>=2e6?"720P":"高清"),specs,mbps,single:!1}}}
const a=/(?:^|[^0-9])(2160|1440|1080|720|540|480)[pP](?:[^0-9a-z]|$)/g;
let o=0,i;
const r=`${n}\n${e.slice(0,4096)}`;
for(;i=a.exec(r);){const l=Number(i[1])||0;l>o&&(o=l)}
const specs=parseSpecs(r);
if(o)return{label:S(0,o),specs,mbps:"",single:!1};
if(/#EXTINF:/i.test(e))return{label:"单线流",specs,mbps:"",single:!0};
return null}
const C="cv.streamQuality.v2",H=24*60*60*1e3,N=420;
let m=null;
function E(){
if(m)return m;
try{const e=localStorage.getItem(C),n=e?JSON.parse(e):{};m=n&&typeof n=="object"?n:{}}
catch{m={}}
return m}
function _(e){
try{const n=Object.entries(e).sort((t,s)=>(s[1].at||0)-(t[1].at||0));localStorage.setItem(C,JSON.stringify(Object.fromEntries(n.slice(0,N))))}
catch{}}
function getStreamMeta(e){
const n=String(e||"");
if(!n)return null;
const t=E()[n];
if(!t||Date.now()-(t.at||0)>H)return null;
if(typeof t.l=="string")return{label:t.l,specs:Array.isArray(t.sp)?t.sp:[],mbps:t.mbps||"",single:!!t.sg};
return null}
function A(e){return getStreamMeta(e)?.label||null}
function D(e,meta){
if(!e||!meta?.label)return;
const t=E();
t[e]={l:meta.label,sp:meta.specs||[],mbps:meta.mbps||"",sg:!!meta.single,at:Date.now()};
_(t)}
const k=new Map;
function probeStreamMeta(e,n=2800){
const t=String(e||"").trim();
if(!/^https?:\/\//i.test(t))return Promise.resolve(null);
const cached=getStreamMeta(t);
if(cached)return Promise.resolve(cached);
const s=M(t);
if(s&&!L(s.label)&&s.label!=="高清")return Promise.resolve({label:s.label,specs:s.specs||[],mbps:"",single:!1});
const a=k.get(t);
if(a)return a;
if(!/m3u8/i.test(t)){
  if(/\.(mp4|mkv|mov|ts|flv|webm)(\?|#|$)/i.test(t)){
    const meta={label:s?.label||"直连",specs:s?.specs||[],mbps:"",single:!0};
    return Promise.resolve(meta)}
  return Promise.resolve(null)}
const o=(async()=>{
try{const r=await K(t,{timeout:n}),l=R(r,t);if(l){D(t,l);return l}return null}
catch{return null}
finally{k.delete(t)}})();
return k.set(t,o),o}
function B(e,n=2800){return probeStreamMeta(e,n).then(r=>r?.label||null)}
function W(e){
const[n,t]=w.useState({});
const s=[];
for(const o of e){
  if(!$(o.quality))continue;
  const r=o.line.episodes[0]?.url||"";
  r&&s.push({url:r})}
const i=s.slice(0,20).map(o=>o.url).join("|");
w.useEffect(()=>{
if(!i)return;
let o=!1;
const r=Array.from(new Set(i.split("|").filter(Boolean))).slice(0,20);
if(r.length===0)return;
const l={};
for(const u of r){
  const hm=getStreamMeta(u),mm=M(u);
  if(hm)l[u]=hm;
  else if(mm&&!L(mm.label))l[u]={label:mm.label,specs:mm.specs||[],mbps:"",single:!1}}
Object.keys(l).length&&t(u=>({...u,...l}));
const c=r.filter(u=>!l[u]);
if(c.length===0)return;
let d=0;
const p=window.setTimeout(()=>{
const u=async()=>{
  for(;!o&&d<c.length;){
    const h=c[d++],q=await probeStreamMeta(h,2600);
    if(o)return;
    t(y=>Object.prototype.hasOwnProperty.call(y,h)?y:{...y,[h]:q||{label:"",specs:[],mbps:"",single:!1}})}};
Promise.all([u(),u(),u()])},180);
return()=>{o=!0,window.clearTimeout(p)}},[i]);
const a={};
for(const o of e){
  const r=o.line.episodes[0]?.url||"";
  r&&Object.prototype.hasOwnProperty.call(n,r)&&(a[o.idx]=n[r].label)}
return a}
function Z(e,n,t){
if(Object.prototype.hasOwnProperty.call(t,n)){
  const s=t[n];
  return s||(e==="高清"?"高清":"清晰度未知")}
return $(e)?e==="高清"?"高清 · 探测中":"探测中…":e}
function useAltQualityProbe(alts,sitesMap,currentSiteId,currentVodId,fetchDetailFn){
const[map,setMap]=w.useState({});
const key=alts.filter(s=>!(s.siteId===currentSiteId&&s.vodId===currentVodId)).slice(0,6).map(s=>`${s.siteId}:${s.vodId}`).join("|");
w.useEffect(()=>{
if(!key)return;
let dead=!1;
const targets=alts.filter(s=>!(s.siteId===currentSiteId&&s.vodId===currentVodId)).slice(0,6);
let idx=0;
const timer=window.setTimeout(()=>{
const worker=async()=>{
  for(;!dead&&idx<targets.length;){
    const s=targets[idx++],kId=`${s.siteId}:${s.vodId}`,site=sitesMap.get(s.siteId);
    if(!site)continue;
    try{
      const detail=await fetchDetailFn(site,s.vodId,{maxAgeMs:6e5});
      if(dead||!detail||!detail.lines?.length)continue;
      const line=detail.lines[0],url=line?.episodes?.[0]?.url||"";
      const sp=url?await probeLineSpeed(url,2600).catch(()=>null):null;
      const meta=sp?.ok?{label:sp.label||"",specs:sp.specs||[],mbps:sp.mbps||""}:(url?await probeStreamMeta(url,2600):null);
      if(dead)return;
      const hint=M(`${s.remarks||""} ${line?.name||""}`);
      const label=meta?.label&&meta.label!=="单线流"?meta.label:(hint?.label||meta?.label||"");
      const specs=[...new Set([...(meta?.specs||[]),...(hint?.specs||[])])];
      setMap(prev=>({...prev,[kId]:{label,specs,mbps:meta?.mbps||"",lines:detail.lines.length,speedMs:sp?.ok?sp.ms:null,speedLineIdx:0,siteName:s.siteName||site.name||s.siteId,vodId:s.vodId}}))}
    catch{}}};
Promise.all([worker(),worker()])},260);
return()=>{dead=!0,window.clearTimeout(timer)}},[key]);
return map}
const T="cv.lineStats.v1",x=400;
let f=null,g=!1,b=0;
function j(){if(f)return f;const e=U(T,{});return f=e&&typeof e=="object"?e:{},f}
function X(){if(!g||!f)return;g=!1;const e=Object.entries(f).sort((n,t)=>(t[1].lastAt||0)-(n[1].lastAt||0));e.length>x&&(f=Object.fromEntries(e.slice(0,x))),F(T,f)}
function G(){g=!0,!b&&(b=window.setTimeout(()=>{b=0,X()},1200))}
function I(e,n,t,s=0){return`${e}:${n}:${t||s}`}
function J(e,n,t,s=0){const i=j()[I(e,n,t,s)];return i&&typeof i=="object"?{ok:0,fail:0,lastMs:0,lastAt:0,lastOkAt:0,...i}:void 0}
function ee(e,n,t,s,i,a){
const o=j(),r=I(e,n,t,s),l=Date.now(),c=o[r]??{ok:0,fail:0,lastMs:0,lastAt:0,lastOkAt:0};
i?(c.ok=Math.min(99,c.ok+1),c.lastOkAt=l,a!=null&&Number.isFinite(a)&&a>=0&&(c.lastMs=Math.round(c.lastMs>0?c.lastMs*.35+a*.65:a))):c.fail=Math.min(99,c.fail+1),c.lastAt=l,o[r]=c,G()}
function Y(e,n=0){
const t=`${e.name} ${P(e.name,n)}`,s=e.episodes[0]?.url??"",meta=s?getStreamMeta(s):null,i=meta?.label&&meta.label!=="单线流"?M(meta.label)||M(`${t} ${s}`):M(`${t} ${s}`);
if(i){
  let a=i.rank>=6?90:i.rank>=5?76:i.rank>=4?62:i.rank>=2?10:2;
  const mb=meta?.mbps?parseFloat(meta.mbps):0;
  if(mb>=3.0)a+=20;
  else if(mb>=1.9)a+=10;
  else if(mb>0&&mb<1.3)a=Math.max(4,a-24);
  if(/原画直连|官方Z|官方S|官方B|官方R/.test(t)&&!/海外-官方C|cloudflare/i.test(t))a+=22;
  return{label:i.label,score:a}}
if(/^kanju:\/\//i.test(s))return{label:"高清",score:32};
return/\.mp4(\?|#|$)/.test(s.toLowerCase())?{label:"待探测",score:24}:/m3u8/.test(`${t} ${s}`.toLowerCase())?{label:"待探测",score:14}:{label:"待探测",score:8}}
const O=/(官方|4K海外|360|索尼|魔都|最大|牛牛|爱坤)/;
function z(e,n,t,s,i){
const a=Y(e,n),o=P(e.name,n);
let r=a.score;
const l=[];
(O.test(o)||O.test(e.name))&&(r+=7,l.push("稳定"));
const c=e.episodes.length;
if(i>0&&(r+=c>=i?12:Math.round(c/i*8),c<i&&l.push("缺集")),/^https:\/\//i.test(e.episodes[0]?.url??"")&&(r+=3),/\.mp4(\?|#|$)/i.test(e.episodes[0]?.url??"")&&(r+=5,l.push("直连")),t&&t.ok+t.fail>0){const d=t.ok+t.fail,p=t.ok/d;r+=Math.round(p*26)-Math.min(24,t.fail*7),t.lastMs>0&&(t.lastMs<=1600?(r+=10,l.push(t.lastMs<=900?"秒开":"流畅")):t.lastMs<=3600?r+=4:(r-=Math.min(14,Math.round((t.lastMs-3600)/700)),l.push("偏慢")))}
return s.historyLineIdx===n&&(r+=11,l.push("上次观看")),s.currentLineIdx===n&&(r+=5),r-=n*.5,{score:Math.round(r*10)/10,quality:a.label,qualityScore:a.score,tags:l}}
function v(e,n,t,s={}){
const i=s.maxEpisodes??Math.max(0,...e.map(o=>o.episodes.length)),a=e.map((o,r)=>{const l=J(n,t,o.name,r),c=z(o,r,l,s,i);return{idx:r,line:o,score:c.score,quality:c.quality,qualityScore:c.qualityScore,episodes:o.episodes.length,stat:l,tags:c.tags,recommended:!1}});
return a.sort((o,r)=>r.score-o.score||o.idx-r.idx),a[0]&&(a[0].recommended=!0),a}
function te(e,n,t,s={}){return e.length===0?0:v(e,n,t,s)[0]?.idx??0}
function ne(e,n,t,s,i,a){
const o=v(e,n,t);
for(const r of o){
  if(r.idx===s)continue;
  const l=a?r.line.episodes.find(d=>d.name===a)??r.line.episodes[Math.min(s,r.line.episodes.length-1)]??r.line.episodes[0]:r.line.episodes[Math.min(s,r.line.episodes.length-1)]??r.line.episodes[0];
  if(!l||i.has(l.url))continue;
  const c=Math.max(0,r.line.episodes.indexOf(l));
  return{lineIdx:r.idx,epIdx:c}}
return null}
function re(e,n,t){
if(!e||e.episodes.length===0)return 0;
if(t){
  const s=e.episodes.findIndex(o=>o.name===t);
  if(s>=0)return s;
  const i=t.replace(/\s+/g,"").toLowerCase(),a=e.episodes.findIndex(o=>o.name.replace(/\s+/g,"").toLowerCase()===i);
  if(a>=0)return a}
return Math.min(Math.max(0,n),e.episodes.length-1)}
function se(e){
if(!e||e.ok+e.fail===0)return"尚未播放";
const n=e.ok+e.fail,t=Math.round(e.ok/n*100),s=e.lastMs>0?` · ${(e.lastMs/1e3).toFixed(1)}s`:"";
return`成功 ${t}%${s}`}
const __SPD_KEY="cv.lineSpeed.v1",__SPD_TTL=15*60*1e3,__SPD_MAX=260;
let __spdMem=null;
const __spdInflight=new Map();
function __spdStore(){
if(__spdMem)return __spdMem;
try{const e=localStorage.getItem(__SPD_KEY),n=e?JSON.parse(e):{};__spdMem=n&&typeof n=="object"?n:{}}catch{__spdMem={}}
return __spdMem}
function __spdSave(){
try{const e=Object.entries(__spdStore()).sort((n,t)=>(t[1].at||0)-(n[1].at||0));localStorage.setItem(__SPD_KEY,JSON.stringify(Object.fromEntries(e.slice(0,__SPD_MAX))))}catch{}}
function getLineSpeed(e){
const n=String(e||"").trim();if(!n)return null;
const t=__spdStore()[n];if(!t)return null;
const i=t.ok?__SPD_TTL:3*60*1e3;
return Date.now()-(t.at||0)>i?null:t}
function __spdPut(e,n){const t=__spdStore();t[e]={...n,at:Date.now()};__spdSave();return t[e]}
function __withTimeout(e,n){
return new Promise((t,i)=>{const a=setTimeout(()=>i(new Error("timeout")),n);Promise.resolve(e).then(r=>{clearTimeout(a),t(r)},r=>{clearTimeout(a),i(r)})})}
async function __probeDirect(e,n){
const t=performance.now();
const run=async(mode)=>{
const c=typeof AbortController<"u"?new AbortController():null,tm=setTimeout(()=>{try{c?.abort()}catch{}},n);
try{
const r=await fetch(e,{method:"GET",headers:{Range:"bytes=0-1023"},signal:c?.signal||void 0,cache:"no-store",mode,credentials:"omit",referrerPolicy:"no-referrer"});
if(mode==="no-cors"||r.ok||r.status===206){try{await r.body?.cancel?.()}catch{}return Math.round(performance.now()-t)}
throw new Error("HTTP "+r.status)}finally{clearTimeout(tm)}};
try{return await run("cors")}catch(err){try{return await run("no-cors")}catch{throw err}}}
function probeLineSpeed(e,n=2800){
const t=String(e||"").trim();
if(!t)return Promise.resolve({ok:!1,ms:99999,at:Date.now()});
const c=getLineSpeed(t);if(c)return Promise.resolve(c);
const a=__spdInflight.get(t);if(a)return a;
const j=(async()=>{
const s=performance.now();
try{
if(t.startsWith("kanju://")){
const r=await __withTimeout(__resolveKanjuUrl(t),n+500),real=String(r?.url||"").trim();
if(!real)return __spdPut(t,{ok:!1,ms:Math.round(performance.now()-s),err:"resolve-empty"});
const isHls=!!r?.isHls||/\.m3u8(\?|#|$)/i.test(real)||/\/m3u8\//i.test(real);
if(isHls){
const txt=await K(real,{timeout:n}),meta=R(txt,real),ms=Math.round(performance.now()-s);
if(meta)D(real,meta);
return meta?__spdPut(t,{ok:!0,ms,url:real,isHls:!0,label:meta.label||"",specs:meta.specs||[],mbps:meta.mbps||""}):__spdPut(t,{ok:!1,ms,url:real,err:"manifest"})}
return __spdPut(t,{ok:!0,ms:Math.round(performance.now()-s),url:real,isHls:!1,label:"直连"})}
if(!/^https?:\/\//i.test(t))return __spdPut(t,{ok:!1,ms:99999,err:"unsupported"});
if(/\.m3u8(\?|#|$)/i.test(t)||/\/m3u8\//i.test(t)){
const txt=await K(t,{timeout:n}),meta=R(txt,t),ms=Math.round(performance.now()-s);
if(meta)D(t,meta);
return meta?__spdPut(t,{ok:!0,ms,url:t,isHls:!0,label:meta.label||"",specs:meta.specs||[],mbps:meta.mbps||""}):__spdPut(t,{ok:!1,ms,err:"manifest"})}
const ms=await __probeDirect(t,n);
return __spdPut(t,{ok:!0,ms:Math.min(99999,ms),url:t,isHls:!1,label:"直连"})}catch(err){
const ms=Math.round(performance.now()-s);
return __spdPut(t,{ok:!1,ms:Math.min(9999,Math.max(1,ms)),err:String(err?.message||err)})}finally{__spdInflight.delete(t)}})();
return __spdInflight.set(t,j),j}
export{v as a,re as b,ee as c,Z as d,probeStreamMeta as e,useAltQualityProbe as f,getLineSpeed as g,probeLineSpeed as h,getStreamMeta as m,ne as p,te as r,se as s,W as u};
