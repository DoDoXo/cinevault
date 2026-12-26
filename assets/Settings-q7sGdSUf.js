import{n as z,at as k,o as P,b as G,r as j,j as e,t as m,u as te,I as O,au as S,z as ne,av as ie,aw as le,d as M,ax as re,aK as useLayout,aL as setLayoutPref}from"./index-LbQbQm_Y.js?v=261";
import{p as ce}from"./danmaku-EDh-fAv1.js?v=261";
function oe(){return{app:"CineVault",version:1,exportedAt:Date.now(),settings:P(k.settings,{}),sites:P(k.sites,[]),favorites:P(k.favorites,[]),history:P(k.history,[]),searchHistory:P(k.searchHistory,[])}}
function de(){const n=JSON.stringify(oe(),null,2),a=new Blob([n],{type:"application/json"}),t=URL.createObjectURL(a),d=document.createElement("a");d.href=t,d.download=`cinevault-backup-${new Date().toISOString().slice(0,10)}.json`,d.click(),setTimeout(()=>URL.revokeObjectURL(t),3e3)}
function he(n){const a=JSON.parse(n);if((a?.app!=="CineVault"&&a?.app!=="LUMIERE")||!a.settings)throw new Error("不是幕境的备份文件");return a}
function me(n){return n.settings&&z(k.settings,n.settings),Array.isArray(n.sites)&&n.sites.length&&z(k.sites,n.sites),Array.isArray(n.favorites)&&z(k.favorites,n.favorites),Array.isArray(n.history)&&z(k.history,n.history),Array.isArray(n.searchHistory)&&z(k.searchHistory,n.searchHistory),{settings:!!n.settings,sites:n.sites?.length??0,favorites:n.favorites?.length??0,history:n.history?.length??0}}
const pe=[
{repo:"hafrey1/LunaTV-config",label:"LunaTV 每日测活源",hint:"每日自动检测可用性的影视 JSON 与代理配置"},
{repo:"puppet680/KVideo-config",label:"KVideo 精选源",hint:"每日自动测活的精简影视源"},
{repo:"mylazily/ziyuanzhan",label:"资源站实时监测",hint:"每 6 小时检测全网采集站在线状态与延迟"},
{repo:"LibreSpark/LibreTV",label:"LibreTV 开源聚合",hint:"开源影视聚合配置与订阅清单"},
{repo:"qist/tvbox",label:"TVBox 多线配置",hint:"高星多线 TVBox 配置仓库"}
];
const ue=["aosikazy.com","example.com","localhost","127.0.0.1"];
const nsfwRe=/18\+|jin18|adult|福利|成人|伦理|麻豆|杏吧|玉兔|香蕉|湿乐园|番号|黑料|精品x|大x子|155api|jkun|sewo|siwa|xiuse|yinwo|apitt|dadia|shayu|lbapi9|bhziyuan|naixx|vnzyz/i;
const q=/https?:\/\/[^\s"'`,;)\]} >\\]+/g;
function xe(n,a){return n===403&&/rate limit/i.test(a)?"GitHub 匿名接口已限流（10 次/分钟），请等待约 1 分钟后重试，或直接点下方推荐仓库":n===404?"仓库不存在或已删除":n===422?"仓库索引过大，GitHub 拒绝返回文件树，请换一个仓库":`GitHub 请求失败（${n}）`}
async function K(n,a=8e3){
const t=new AbortController,d=window.setTimeout(()=>t.abort(),a);
try{const r=await fetch(n,{signal:t.signal,headers:{Accept:"application/vnd.github+json"}});if(!r.ok){const f=await r.text().catch(()=>"");throw new Error(xe(r.status,f))}return await r.json()}
catch(r){throw r?.name==="AbortError"?new Error("GitHub 请求超时，请检查网络后重试"):r}
finally{window.clearTimeout(d)}}
async function J(n,a=7e3){const t=await ge(`https://ungh.cc${n}`,a);return JSON.parse(t)}
async function ge(n,a){
const t=new AbortController,d=window.setTimeout(()=>t.abort(),a);
try{const r=await fetch(n,{signal:t.signal});if(!r.ok)throw new Error(`HTTP ${r.status}`);return await r.text()}
finally{window.clearTimeout(d)}}
async function F(n,a=4500){
const t=new AbortController,d=window.setTimeout(()=>t.abort(),a);
try{const r=await fetch(n,{signal:t.signal});return r.ok?await r.text():""}
catch{return""}
finally{window.clearTimeout(d)}}
function je(n){const a=n.trim();if(!a)return null;const t=a.match(/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/i);return t?t[1].replace(/\.git$/,""):/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(a)?a:null}
async function be(n){
const a=n.trim()||"4k tvbox",t=encodeURIComponent(`${a} (tvbox OR maccms OR LunaTV OR 影视 OR 蓝光)`);
try{return(await K(`https://api.github.com/search/repositories?q=${t}&sort=stars&order=desc&per_page=12`)).items||[]}
catch(d){const r=d.message||"";throw/限流/.test(r)?new Error("GitHub 搜索接口暂时限流；可直接点下方推荐仓库（走免限流通道扫描），或稍后再搜"):d}}
async function ve(n){
try{return await K(`https://api.github.com/repos/${n}`)}
catch(a){try{const t=await J(`/repos/${n}`);return{full_name:t.repo.repo,description:t.repo.description,stargazers_count:t.repo.stars,default_branch:t.repo.defaultBranch||"main",html_url:`https://github.com/${t.repo.repo}`}}catch{throw a}}}
function fe(n){
let a=n.trim().replace(/[.,'"]+$/g,"");
const px=/\?url=(https?:\/\/.+)$/i.exec(a);
if(px)a=decodeURIComponent(px[1]);
if(!/^https?:\/\//i.test(a))return null;
try{const d=new URL(a).hostname.toLowerCase();if(ue.some(r=>d===r||d.endsWith(`.${r}`)))return null}
catch{return null}
let t=null;
if(/\/api\.php\/provide\/vod/i.test(a)||/\/provide\/vod/i.test(a))t="maccms";
else if(/^kanju:\/\//i.test(a))t="kanju";
else if(/\/api\.php\/app(\/|$|\?)/i.test(a)||/\/xgapp\.php\/v[23](\/|$|\?)/i.test(a))t="appysv2";
return t?(a=a.replace(/[?#].*$/,"").replace(/(\/api\.php\/provide\/vod)\/.*$/i,"$1"),{kind:t,api:a}):null}
function Ne(n){
if(/4K|2160|UHD/i.test(n))return"4K";
if(/2K|1440/i.test(n))return"2K";
if(/原盘|REMUX|BDMV/i.test(n))return"原盘";
if(/蓝光|Blu\s*Ray|BluRay/i.test(n))return"蓝光";
if(/1080/i.test(n))return"1080P"}
function ye(n,a,t){
if(nsfwRe.test(t))return[];
const d=[];
try{
  const j=JSON.parse(n);
  if(j&&typeof j=="object"){
    const rows=Array.isArray(j)?j:Array.isArray(j.data)?j.data:j.api_site&&typeof j.api_site=="object"?Object.values(j.api_site):[];
    for(const item of rows){
      if(!item||typeof item!="object")continue;
      const rawUrl=String(item.api||item.baseUrl||item.url||"");
      const rawName=String(item.name||"").replace(/^🎬[- ]*/,"").trim();
      const extra=`${rawName} ${item.description||""} ${(item.tags||[]).join(" ")}`;
      if(/🔞/.test(item.name||"")||item.group==="adult"||nsfwRe.test(extra+" "+rawUrl))continue;
      const u=fe(rawUrl);
      if(!u)continue;
      d.push({id:`${u.api}|${t}`,name:rawName||`${a.split("/")[1]||a}`,api:u.api,kind:u.kind,quality:Ne(extra)||void 0,repo:a,path:t})}
    if(d.length)return d}}
catch{}
q.lastIndex=0;
let r;
for(;(r=q.exec(n))!==null;){
  const f=r[0],u=fe(f);
  if(!u)continue;
  const ctx=`${t} ${n.slice(Math.max(0,r.index-60),r.index+60)}`;
  if(nsfwRe.test(ctx+" "+u.api))continue;
  const $=Ne(ctx);
  let y="";
  try{y=new URL(u.api).hostname.replace(/^www\./,"")}catch{y="source"}
  const l=`${a.split("/")[1]||a}·${y}`;
  d.push({id:`${u.api}|${t}`,name:l,api:u.api,kind:u.kind,quality:$,repo:a,path:t})}
return d}
function we(n){
const a=n.toLowerCase();
let t=0;
if(/adult|18\+|jin18/.test(a))return-99;
return/online\.json|jin18\.json|lite\.json/.test(a)&&(t+=10),/4k|2160|uhd/.test(a)&&(t+=6),/蓝光|blu|remux/.test(a)&&(t+=6),/2k|高清|hd/.test(a)&&(t+=4),/tvbox|config|线路|api|source|接口|点播|vod/.test(a)&&(t+=3),a.endsWith(".json")&&(t+=2),a.endsWith(".txt")&&(t+=1),/readme|copyright|license|package|lock/.test(a)&&(t-=8),t}
async function ke(n){
const a=n.default_branch||"main";
let t=[];
try{t=(await K(`https://api.github.com/repos/${n.full_name}/git/trees/${encodeURIComponent(a)}?recursive=1`,9e3)).tree||[]}
catch(l){try{t=((await J(`/repos/${n.full_name}/files/${encodeURIComponent(a)}`)).files||[]).map(h=>({path:h.path,type:h.type||"blob",size:h.size??0}))}catch{throw l}}
const d=t.filter(l=>l.type==="blob"&&l.path&&/\.(json|txt|js|m3u|conf|cfg|ini)$/i.test(l.path)).filter(l=>!/(^|\/)(node_modules|dist|build|\.git|vendor|assets|public\/vendor)\//i.test(l.path)).filter(l=>(l.size||0)<9e5).map(l=>({path:l.path,score:we(l.path),size:l.size||0})).filter(l=>l.score>-20).sort((l,x)=>x.score-l.score||l.path.length-x.path.length).slice(0,20),r=[],f=new Set;
let u=0,N=0;
const $=Date.now()+11e3,y=async()=>{
for(;u<d.length&&r.length<60&&Date.now()<$;){
  const l=d[u++],x=l.path.split("/").map(encodeURIComponent).join("/");
  let h=await F(`https://cdn.jsdelivr.net/gh/${n.full_name}@${encodeURIComponent(a)}/${x}`,4500);
  if(h||(h=await F(`https://raw.githubusercontent.com/${n.full_name}/${encodeURIComponent(a)}/${x}`,3500)),N++,!(!h||h.length<20))for(const C of ye(h.slice(0,6e5),n.full_name,l.path)){
    const w=C.api.replace(/\/+$/,"").toLowerCase();
    if(!f.has(w)&&(f.add(w),r.push(C),r.length>=60))break}}};
await Promise.all(Array.from({length:8},()=>y()));
const b=l=>l==="4K"?6:l==="2K"?5:l==="原盘"?5:l==="蓝光"?4:l==="1080P"?3:1;
return r.sort((l,x)=>b(x.quality)-b(l.quality)),{sources:r,scannedFiles:N}}
function Ce(){
const{sites:n,addSite:a}=G(),[t,d]=j.useState("4k 蓝光 tvbox"),[r,f]=j.useState([]),[u,N]=j.useState([]),[$,y]=j.useState(""),[b,l]=j.useState(""),[x,h]=j.useState(""),C=new Set(n.map(i=>i.api.replace(/\/+$/,"").toLowerCase())),w=i=>C.has(i.api.replace(/\/+$/,"").toLowerCase())?(m(`已存在：${i.name}`),!1):(a(i.name,i.api,{kind:i.kind,quality:i.quality}),C.add(i.api.replace(/\/+$/,"").toLowerCase()),!0),A=async i=>{
l("scan"),y(i.full_name),N([]),h(`正在扫描 ${i.full_name} 的高清影视接口（已自动过滤非正常分类）…`);
try{const{sources:p,scannedFiles:g}=await ke(i);N(p),h(p.length?`扫描 ${g} 个文件，找到 ${p.length} 个直连接口，点「导入」即可加入订阅`:`扫描 ${g} 个文件，未发现可直接接入的 MacCMS / AppYs 接口（部分仓库使用爬虫协议）`)}
catch(p){h(p.message||"扫描失败")}
finally{l("")}},B=async i=>{
if(i){l("scan"),y(i),h(`正在打开推荐仓库 ${i}…`);try{const g=await ve(i);await A(g)}catch(g){h(g.message||"打开仓库失败"),l("")}return}
const p=je(t);
if(p){await B(p);return}
l("search"),N([]),h("正在全网搜索 GitHub 公开影视源仓库…");
try{const g=await be(t);f(g),h(g.length?`找到 ${g.length} 个仓库，点「扫描接口」提取直连线路`:"没有找到相关仓库，换个关键词或直接点推荐仓库")}
catch(g){h(g.message||"搜索失败")}
finally{l("")}},R=()=>{
let i=0;
for(const p of u)w(p)&&i++;
m(i?`已导入 ${i} 个源，正在加入订阅列表`:"这些源都已经在订阅列表里了")};
return e.jsxs("div",{className:"glass-panel",style:{padding:14,marginBottom:12},children:[e.jsxs("div",{className:"row",style:{justifyContent:"space-between",marginBottom:8},children:[e.jsx("div",{style:{fontWeight:700,fontSize:15},children:"GitHub 全网找高清源"}),e.jsx("span",{className:"tag tag--good",children:"2026 每日测活"})]}),e.jsx("p",{className:"faint",style:{margin:"0 0 10px",lineHeight:1.6,fontSize:12.5},children:"全网搜索 GitHub 公开仓库（支持 LunaTV / KVideo / 资源站监测 / TVBox 配置），自动过滤失效与违规内容，一键导入可用影视接口。也可粘贴 owner/repo。"}),e.jsxs("div",{className:"row",style:{gap:8,marginBottom:8},children:[e.jsx("input",{className:"input",style:{flex:1},value:t,onChange:i=>d(i.target.value),placeholder:"关键词（4k 蓝光 LunaTV）或 owner/repo",onKeyDown:i=>{i.key==="Enter"&&!b&&B()}}),e.jsx("button",{className:"btn btn-primary btn-sm",disabled:!!b,onClick:()=>void B(),children:b==="search"?"搜索中…":"全网搜源"})]}),e.jsx("div",{className:"row",style:{gap:6,flexWrap:"wrap",marginBottom:8},children:pe.map(i=>e.jsx("button",{className:"btn btn-ghost btn-sm",disabled:!!b,title:i.hint,onClick:()=>void B(i.repo),children:i.label},i.repo))}),x?e.jsx("div",{className:"faint",style:{fontSize:12.5,lineHeight:1.6,marginBottom:8},children:x}):null,r.length?e.jsx("div",{style:{display:"grid",gap:8,marginBottom:8},children:r.map(i=>e.jsxs("div",{className:"row",style:{gap:8,alignItems:"flex-start",padding:"8px 0",borderTop:"1px solid rgba(255,255,255,.06)"},children:[e.jsxs("div",{style:{flex:1,minWidth:0},children:[e.jsx("div",{style:{fontWeight:650,fontSize:13.5,wordBreak:"break-all"},children:i.full_name}),e.jsx("div",{className:"faint ellipsis",style:{fontSize:12},children:i.description||"暂无简介"}),e.jsxs("div",{className:"faint",style:{fontSize:11.5},children:["★ ",i.stargazers_count," · 分支 ",i.default_branch]})]}),e.jsx("button",{className:"ping-btn",disabled:!!b,onClick:()=>void A(i),children:b==="scan"&&$===i.full_name?"扫描中…":"扫描接口"})]},i.full_name))}):null,u.length?e.jsxs(e.Fragment,{children:[e.jsxs("div",{className:"row",style:{justifyContent:"space-between",marginBottom:6},children:[e.jsxs("span",{style:{fontSize:13,fontWeight:650},children:["发现 ",u.length," 个接口 · ",$]}),e.jsx("button",{className:"btn btn-primary btn-sm",onClick:R,children:"全部导入"})]}),e.jsx("div",{style:{display:"grid",gap:6,maxHeight:330,overflowY:"auto"},children:u.map(i=>{const p=C.has(i.api.replace(/\/+$/,"").toLowerCase());return e.jsxs("div",{className:"row",style:{gap:8,padding:"8px 0",borderTop:"1px solid rgba(255,255,255,.06)"},children:[e.jsxs("div",{style:{flex:1,minWidth:0},children:[e.jsxs("div",{className:"row",style:{gap:6,flexWrap:"wrap"},children:[e.jsx("span",{style:{fontSize:13,fontWeight:650},children:i.name}),i.quality?e.jsx("span",{className:"tag tag--good",children:i.quality}):null,e.jsx("span",{className:"tag",children:i.kind==="kanju"?"看剧AI":i.kind==="appysv2"?"AppYs":"苹果CMS"})]}),e.jsx("div",{className:"site-api ellipsis",children:i.api}),e.jsx("div",{className:"faint ellipsis",style:{fontSize:11},children:i.path})]}),e.jsx("button",{className:"ping-btn",disabled:p,onClick:()=>w(i),children:p?"已导入":"导入"})]},i.id)})})]}):null,b==="scan"?e.jsx("div",{className:"faint",style:{fontSize:12,marginTop:6},children:"正在读取仓库文件，通常需要 3–10 秒…"}):null]})}
const Se=[{tier:"off",label:"关闭"},{tier:"fsr",label:"真人 FSR1"},{tier:"performance",label:"动画·性能"},{tier:"balanced",label:"动画·平衡"},{tier:"quality",label:"动画·质量"}],$e=[{key:"aurora",label:"极光蓝"},{key:"ember",label:"余烬橙"},{key:"forest",label:"森野绿"},{key:"void",label:"纯色"},{key:"custom",label:"自定义图"}];
function Ae(){
const n=te(),lay=useLayout(),{settings:a,updateSettings:t,sites:d,addSite:r,removeSite:f,toggleSite:u,restorePresetSites:N,clearHistory:$,clearFavorites:y,removePrivateData:b,history:l,favorites:x}=G(),[h,C]=j.useState(""),[w,A]=j.useState(""),[B,R]=j.useState({}),[i,p]=j.useState(""),[g,E]=j.useState(!1),[L,I]=j.useState(""),[H,W]=j.useState(""),U=j.useRef(null),D=async s=>{
R(c=>({...c,[s.id]:"testing"}));
const o=Date.now();
try{const c=await le(s);M(s.id,!0,c),R(v=>({...v,[s.id]:c}))}
catch{M(s.id,!1,Date.now()-o),R(c=>({...c,[s.id]:"fail"}))}},V=async()=>{
const s=d.filter(o=>o.enabled);
m(`开始测试 ${s.length} 个片源…`),await Promise.all(s.map(o=>D(o)))},Y=()=>{
if(!w.trim())return m("请填写接口地址");
try{new URL(w.trim())}catch{return m("接口地址格式不对，需要以 http(s):// 开头")}
r(h,w),C(""),A(""),m("已添加订阅")},X=()=>{
try{const s=JSON.parse(i);if(!Array.isArray(s))throw new Error("bad");let o=0;for(const c of s){const v=String(c.api??c.url??"").trim();if(!v)continue;const T=c.kind==="kanju"||c.kind==="appysv2"||c.kind==="maccms"?c.kind:void 0,_=["4K","2K","原盘","蓝光","1080P","综合"].includes(String(c.quality))?c.quality:void 0;r(String(c.name??""),v,{kind:T,quality:_}),o++}p(""),E(!1),m(`已导入 ${o} 条订阅`)}
catch{m('JSON 格式不对，应为 [{"name":"名称","api":"接口地址"}]')}},Z=async()=>{
if(!a.danmakuBase.trim())return m("请先填写弹幕服务地址");
W("测试中…");
const s=await ce(a.danmakuBase);
W(s.ok?`连接成功 · ${s.ms}ms`:`连接失败：${s.error??"未知错误"}`)},Q=async s=>{
const o=s.target.files?.[0];
if(s.target.value="",!!o)try{const c=await o.text(),v=he(c),T=me(v);m(`已导入：订阅 ${T.sites} 条、收藏 ${T.favorites} 条、历史 ${T.history} 条，即将刷新`),setTimeout(()=>window.location.reload(),900)}catch(c){m(c.message||"导入失败")}},ee=()=>{
const s=L.trim();
if(a.privacyPin&&s===""){t({privacyPin:""}),I(""),m("已关闭隐私空间（PIN 已清除）");return}
if(!/^\d{4}$/.test(s))return m("PIN 需要是 4 位数字");
t({privacyPin:s}),I(""),m("隐私空间 PIN 已保存")},se=()=>{
try{let s=0;for(let o=0;o<localStorage.length;o++){const c=localStorage.key(o);s+=(localStorage.getItem(c)??"").length*2}return re(s)}catch{return"—"}};
return e.jsxs("div",{className:"page",children:[e.jsx("header",{className:"page-head",children:e.jsxs("div",{className:"page-head__copy",children:[e.jsxs("div",{className:"eyebrow",children:[e.jsx("span",{className:"sec-dot"}),"CONTROL CENTER"]}),e.jsx("h1",{children:"我的"}),e.jsx("p",{children:"播放、片源、外观与数据都从这里管理。"})]})}),e.jsxs("section",{className:"glass-panel settings-hero",children:[e.jsxs("div",{className:"settings-hero__row",children:[e.jsx("div",{className:"settings-hero__avatar",style:{padding:0,overflow:"hidden",background:"#07090f",border:"1px solid rgba(255,255,255,.18)"},children:e.jsx("img",{src:"./icons/icon-192.png?v=2",alt:"幕境",style:{width:"100%",height:"100%",objectFit:"cover",display:"block"}})}),e.jsxs("div",{className:"grow",children:[e.jsx("h2",{children:"幕境 LUMIÈRE"}),e.jsxs("p",{children:["Liquid Glass UI · v2.6.0 · 已启用 ",d.filter(s=>s.enabled).length," 个片源"]})]}),e.jsx("button",{className:"icon-btn",onClick:()=>n("/search"),"aria-label":"搜索",children:e.jsx(O,{name:"search",size:18})})]}),e.jsx("div",{className:"quick-grid",children:[{icon:"download",label:"离线缓存",to:"/downloads"},{icon:"local",label:"本地视频",to:"/local"},{icon:"nas",label:"NAS / 原盘",to:"/nas"}].map(s=>e.jsxs("button",{className:"quick-tile",onClick:()=>n(s.to),children:[e.jsx(O,{name:s.icon,size:21}),e.jsx("span",{children:s.label})]},s.to))})]}),e.jsxs("div",{className:"settings-group",children:[e.jsx("div",{className:"g-title",children:"播放"}),e.jsxs("div",{className:"glass-panel settings-card",children:[e.jsxs("div",{className:"set-row",children:[e.jsx("div",{className:"lbl",children:e.jsx("b",{children:"播完自动下一集"})}),e.jsx(S,{on:a.autoNext,onChange:s=>t({autoNext:s})})]}),e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"出错自动换源"}),e.jsx("span",{children:"线路加载失败时自动切到下一条线路或同名片源"})]}),e.jsx(S,{on:a.autoSwitchSource,onChange:s=>t({autoSwitchSource:s})})]}),e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"仅优先 1080P ~ 4K 高清源"}),e.jsx("span",{children:"自动过滤低于 1080P 的低清线路，始终首选 4K / 1080P 高码率直连"})]}),e.jsx(S,{on:a.min1080p!==!1,onChange:s=>t({min1080p:s})})]}),e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"记忆播放进度"}),e.jsx("span",{children:"退出后下次从上次位置继续播放"})]}),e.jsx(S,{on:a.rememberProgress,onChange:s=>t({rememberProgress:s})})]}),e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"记住音量"}),e.jsx("span",{children:"每部剧单独记住上次音量，下次打开自动恢复"})]}),e.jsx(S,{on:a.rememberVolume,onChange:s=>t({rememberVolume:s})})]}),e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"自动跳过片头 / 片尾"}),e.jsx("span",{children:"在播放页标记过本剧片头结束点、片尾开始点后，每集自动跳过一次"})]}),e.jsxs("div",{className:"row",style:{gap:8},children:[e.jsx("button",{className:`chip ${a.skipIntro?"active":""}`,onClick:()=>t({skipIntro:!a.skipIntro}),children:"片头"}),e.jsx("button",{className:`chip ${a.skipOutro?"active":""}`,onClick:()=>t({skipOutro:!a.skipOutro}),children:"片尾"})]})]}),e.jsxs("div",{className:"set-row col",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"4K 实时超分默认档位"}),e.jsx("span",{children:"WebGL2 逐帧超分；播放页点「4K」可随时开关或换档，真 4K 片源自动旁路省电"})]}),e.jsx("div",{className:"chips",children:Se.map(s=>e.jsx("button",{className:`chip ${a.upscaleTier===s.tier?"active":""}`,onClick:()=>t({upscaleTier:s.tier}),children:s.label},s.tier))})]}),e.jsxs("div",{className:"set-row col",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"默认倍速"}),e.jsx("span",{children:"长按画面左右滑动可在 0.1×–5× 之间无级切换"})]}),e.jsx("div",{className:"chips",children:[.5,.75,1,1.25,1.5,2,3].map(s=>e.jsxs("button",{className:`chip ${a.defaultSpeed===s?"active":""}`,onClick:()=>t({defaultSpeed:s}),children:[s,"×"]},s))})]})]})]}),e.jsxs("div",{className:"settings-group",children:[e.jsx("div",{className:"g-title",children:"弹幕"}),e.jsxs("div",{className:"glass-panel settings-card",children:[e.jsxs("div",{className:"set-row",children:[e.jsx("div",{className:"lbl",children:e.jsx("b",{children:"默认开启弹幕"})}),e.jsx(S,{on:a.danmakuEnabled,onChange:s=>t({danmakuEnabled:s})})]}),e.jsxs("div",{className:"set-row col",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"弹幕服务地址"}),e.jsx("span",{children:"兼容 danmu-api 协议的服务地址，如 http://192.168.1.10:9321"})]}),e.jsx("input",{className:"input",placeholder:"http://192.168.1.10:9321",value:a.danmakuBase,autoCapitalize:"off",autoCorrect:"off",onChange:s=>t({danmakuBase:s.target.value})}),e.jsxs("div",{className:"row",style:{marginTop:8},children:[e.jsx("button",{className:"btn btn-ghost btn-sm",onClick:()=>void Z(),children:"测试连接"}),H?e.jsx("span",{className:"faint",children:H}):null]})]}),e.jsxs("div",{className:"set-row col",children:[e.jsxs("div",{className:"row between",style:{width:"100%"},children:[e.jsx("b",{style:{fontWeight:500,fontSize:14.5},children:"弹幕不透明度"}),e.jsxs("span",{className:"faint",children:[Math.round(a.danmakuOpacity*100),"%"]})]}),e.jsx("input",{className:"slider",type:"range",min:.2,max:1,step:.05,value:a.danmakuOpacity,onChange:s=>t({danmakuOpacity:Number(s.target.value)}),style:{marginTop:10}})]}),e.jsxs("div",{className:"set-row",children:[e.jsx("div",{className:"lbl",children:e.jsx("b",{children:"显示范围"})}),e.jsxs("div",{className:"chips",children:[e.jsx("button",{className:`chip ${a.danmakuMode==="half"?"active":""}`,onClick:()=>t({danmakuMode:"half"}),children:"半屏"}),e.jsx("button",{className:`chip ${a.danmakuMode==="full"?"active":""}`,onClick:()=>t({danmakuMode:"full"}),children:"满屏"})]})]}),e.jsxs("div",{className:"set-row col",children:[e.jsxs("div",{className:"row between",style:{width:"100%"},children:[e.jsx("b",{style:{fontWeight:500,fontSize:14.5},children:"弹幕字号"}),e.jsxs("span",{className:"faint",children:[a.danmakuFontSize,"px"]})]}),e.jsx("input",{className:"slider",type:"range",min:12,max:26,step:1,value:a.danmakuFontSize,onChange:s=>t({danmakuFontSize:Number(s.target.value)}),style:{marginTop:10}})]}),e.jsxs("div",{className:"set-row",children:[e.jsx("div",{className:"lbl",children:e.jsx("b",{children:"弹幕速度"})}),e.jsx("div",{className:"chips",children:[{v:.75,label:"慢"},{v:1,label:"标准"},{v:1.35,label:"快"}].map(s=>e.jsx("button",{className:`chip ${Math.abs(a.danmakuSpeed-s.v)<.01?"active":""}`,onClick:()=>t({danmakuSpeed:s.v}),children:s.label},s.v))})]}),e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"防重叠"}),e.jsx("span",{children:"同一轨道上一条弹幕飞过右边缘后才发下一条，挤不下时宁可不发也不叠字"})]}),e.jsx(S,{on:a.danmakuAntiOverlap,onChange:s=>t({danmakuAntiOverlap:s})})]}),e.jsxs("div",{className:"set-row col",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"弹幕屏蔽词"}),e.jsx("span",{children:"命中任意词就不显示，空格或逗号分隔，例如：剧透 广告 引战"})]}),e.jsx("input",{className:"input",placeholder:"空格或逗号分隔",value:a.danmakuBlock,onChange:s=>t({danmakuBlock:s.target.value})})]})]})]}),e.jsxs("div",{className:"settings-group",children:[e.jsxs("div",{className:"g-title",children:["订阅管理（",d.filter(s=>s.enabled).length,"/",d.length," 已启用）"]}),e.jsx("p",{className:"faint",style:{margin:"-4px 4px 10px",lineHeight:1.6},children:"已移除失效的旧 4K 源，默认接入实测可用的 1080P 真高清直连源；真 4K/原盘/杜比视界请通过「NAS / 原盘」挂载 Alist/OpenList/Jellyfin，或在下方扫描 GitHub 每日测活仓库。"}),e.jsx("div",{className:"glass-panel settings-card",style:{marginBottom:12},children:d.map(s=>{const o=B[s.id],c=ne(s.id),v=c.tone==="good"||c.tone==="ok"?"good":c.tone==="bad"?"bad":"";return e.jsxs("div",{className:"site-manage-row",children:[e.jsx(S,{on:s.enabled,onChange:()=>u(s.id)}),e.jsxs("div",{className:"grow",children:[e.jsxs("div",{className:"row",style:{gap:6,flexWrap:"wrap"},children:[e.jsx("span",{className:"site-name",children:s.name}),s.quality?e.jsx("span",{className:"tag tag--good",children:s.quality}):null,s.kind==="kanju"?e.jsx("span",{className:"tag",children:"看剧AI"}):s.kind==="appysv2"?e.jsx("span",{className:"tag",children:"AppYs"}):null,e.jsx("span",{className:`tag ${v?`tag--${v}`:""}`,children:c.label})]}),e.jsx("div",{className:"site-api ellipsis",children:s.api})]}),e.jsx("button",{className:"ping-btn",onClick:()=>void D(s),disabled:o==="testing",children:o==="testing"?"测速中…":o==="fail"?"超时":typeof o=="number"?`${o}ms`:"测速"}),e.jsx("button",{className:"icon-btn plain",style:{width:32,height:32},onClick:()=>f(s.id),"aria-label":"删除站点",children:e.jsx(O,{name:"trash",size:15})})]},s.id)})}),e.jsxs("div",{className:"row",style:{marginBottom:10,flexWrap:"wrap"},children:[e.jsx("button",{className:"btn btn-ghost btn-sm",onClick:()=>void V(),children:"全部测速"}),e.jsx("button",{className:"btn btn-ghost btn-sm",onClick:()=>{N(),m("已恢复 2026 实测高清内置清单")},children:"恢复内置清单"}),e.jsx("button",{className:"btn btn-ghost btn-sm",onClick:()=>E(s=>!s),children:"JSON 导入"})]}),e.jsx(Ce,{}),g?e.jsxs("div",{className:"glass-panel",style:{padding:14,marginBottom:10},children:[e.jsx("textarea",{className:"input",rows:3,placeholder:'[{"name":"我的站","api":"https://example.com/api.php/provide/vod"}]',value:i,onChange:s=>p(s.target.value)}),e.jsx("button",{className:"btn btn-primary btn-sm",style:{marginTop:8},onClick:X,children:"导入"})]}):null,e.jsxs("div",{className:"glass-panel",style:{padding:16,marginBottom:10},children:[e.jsxs("div",{className:"field",children:[e.jsx("label",{children:"添加苹果 CMS / AppYs 采集源"}),e.jsx("input",{className:"input",placeholder:"名称（如：我的资源站）",value:h,onChange:s=>C(s.target.value)})]}),e.jsx("div",{className:"field",children:e.jsx("input",{className:"input",placeholder:"接口地址：https://.../api.php/provide/vod",value:w,autoCapitalize:"off",autoCorrect:"off",onChange:s=>A(s.target.value)})}),e.jsxs("button",{className:"btn btn-primary btn-sm",onClick:Y,children:[e.jsx(O,{name:"plus",size:15})," 添加订阅"]})]})]}),e.jsxs("div",{className:"settings-group",children:[e.jsx("div",{className:"g-title",children:"网络"}),e.jsxs("div",{className:"glass-panel settings-card",children:[e.jsxs("div",{className:"set-row col",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"CORS 代理地址（仅浏览器 / PWA 需要）"}),e.jsxs("span",{children:["采集站大多不允许浏览器跨域。装成 iOS/Android App 后走原生网络不需要代理；纯网页版可填自建 CF Worker 代理（支持 ","{url}"," 占位符）"]})]}),e.jsx("input",{className:"input",placeholder:"留空 = 直连",value:a.corsProxy,autoCapitalize:"off",autoCorrect:"off",onChange:s=>t({corsProxy:s.target.value})})]}),e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"请求超时"}),e.jsx("span",{children:"单次接口请求最长时间"})]}),e.jsx("select",{className:"input",style:{width:110,height:36},value:a.timeout,onChange:s=>t({timeout:Number(s.target.value)}),children:[6e3,8e3,1e4,15e3,2e4].map(s=>e.jsxs("option",{value:s,children:[s/1e3," 秒"]},s))})]})]})]}),e.jsxs("div",{className:"settings-group",children:[e.jsx("div",{className:"g-title",children:"外观与布局"}),e.jsx("div",{className:"glass-panel settings-card",children:e.jsxs("div",{className:"set-row col",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"屏幕比例与布局模式"}),e.jsxs("span",{children:["当前视口 ",lay.width,"×",lay.height,"（",lay.orientation==="landscape"?"横屏":"竖屏"," · 识别为",lay.detected==="desktop"?"桌面影院":lay.detected==="tablet"?"平板·宽屏":lay.detected==="phone-landscape"?"手机横屏":"手机竖屏",lay.touch?" · 触控":" · 键鼠","）"]})]}),e.jsx("div",{className:"chips",children:[{k:"auto",n:"自动识别比例（推荐）"},{k:"phone",n:"手机布局"},{k:"tablet",n:"平板·宽屏"},{k:"desktop",n:"桌面影院"}].map(o=>e.jsx("button",{className:`chip ${lay.pref===o.k?"active":""}`,onClick:()=>{setLayoutPref(o.k),m(`已切为：${o.n}`)},children:o.n},o.k))}),e.jsx("div",{className:"faint",style:{fontSize:11.5,lineHeight:1.65,marginTop:2},children:"自动识别会综合视口尺寸、横竖屏、分屏与触控/键鼠指针：手机竖屏、手机横屏、平板宽屏、桌面影院四种布局自动切换；手动选择后固定为该布局，点「自动识别比例」即可恢复。"})]})})]}),e.jsxs("div",{className:"settings-group",children:[e.jsx("div",{className:"g-title",children:"数据与备份"}),e.jsxs("div",{className:"glass-panel settings-card",children:[e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"导出备份"}),e.jsx("span",{children:"订阅、收藏、历史、设置导出为 JSON 文件"})]}),e.jsx("button",{className:"btn btn-ghost btn-sm",onClick:()=>{de(),m("备份文件已生成")},children:"导出"})]}),e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"导入备份"}),e.jsx("span",{children:"从 JSON 备份恢复（会覆盖当前数据）"})]}),e.jsx("button",{className:"btn btn-ghost btn-sm",onClick:()=>U.current?.click(),children:"选择文件"}),e.jsx("input",{ref:U,type:"file",accept:"application/json,.json",hidden:!0,onChange:s=>void Q(s)})]}),e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"清空观看历史 / 收藏"}),e.jsx("span",{children:"仅清除本机观影记录，不影响片源订阅"})]}),e.jsxs("div",{className:"row",style:{gap:6},children:[e.jsx("button",{className:"btn btn-danger btn-sm",onClick:()=>{$(),m("已清空观看历史")},children:"清历史"}),e.jsx("button",{className:"btn btn-danger btn-sm",onClick:()=>{y(),m("已清空收藏")},children:"清收藏"})]})]}),e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"本机占用"}),e.jsxs("span",{children:["本地配置与列表数据约 ",se(),"；离线视频另存于 IndexedDB"]})]}),e.jsx("button",{className:"btn btn-ghost btn-sm",onClick:()=>{try{Object.keys(localStorage).filter(s=>s.startsWith("cv.homeFeed")).forEach(s=>localStorage.removeItem(s)),sessionStorage.removeItem("cv.feed")}catch{}m("已清除首页缓存")},children:"清缓存"})]}),e.jsxs("div",{className:"set-row",children:[e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"检查更新"}),e.jsx("span",{children:"清除离线外壳并重新加载最新版本（首页缓存也会刷新）"})]}),e.jsx("button",{className:"btn btn-ghost btn-sm",onClick:async()=>{if(typeof window.__cvCheckUpdate=="function"){const st=await window.__cvCheckUpdate();if(st==="APK"||st==="WEB")return;if(st==="LATEST"){m("当前已是最新版本（v2.6.0）");return}}try{Object.keys(localStorage).filter(o=>o.startsWith("cv.homeFeed")).forEach(o=>localStorage.removeItem(o))}catch{}try{if("caches"in window){const o=await caches.keys();await Promise.all(o.map(c=>caches.delete(c)))}}catch{}try{if("serviceWorker"in navigator){const o=await navigator.serviceWorker.getRegistrations();await Promise.all(o.map(c=>c.unregister()))}}catch{}const s=new URL(location.href);s.searchParams.set("v",Date.now().toString()),location.replace(s.toString())},children:"检查更新"})]})]})]}),e.jsxs("div",{className:"settings-group",children:[e.jsx("div",{className:"g-title",children:"关于"}),e.jsxs("div",{className:"glass-panel settings-card",children:[e.jsx("div",{className:"set-row",children:e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"幕境 LUMIÈRE"}),e.jsx("span",{children:"版本 2.6.0 · React 19 + Tailwind CSS v4 + Capacitor · 私人巨幕高码率版"})]})}),e.jsx("div",{className:"set-row",children:e.jsxs("div",{className:"lbl",children:[e.jsx("b",{children:"免责声明"}),e.jsx("span",{children:"本程序不提供任何影视内容，所有片源来自公开采集接口订阅；请遵守当地法律，仅用于学习交流。"})]})})]})]}),e.jsx("div",{style:{height:20}})]})}
export{Ae as default};
