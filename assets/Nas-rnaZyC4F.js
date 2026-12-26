import{aG as $,aH as D,u as T,b as A,r as N,j as s,I as b,ax as E,t as x}from"./index-LbQbQm_Y.js?v=271";
import{q as parseQuality}from"./quality-CYgpYXzP.js?v=271";

const LS_SERVERS="cv.nas.servers.v1",LS_TMDB="cv.tmdbMeta.v1";
function I(a){return`Basic ${btoa(`${a.user}:${a.pass}`)}`}
function loadJson(k,d){try{const v=JSON.parse(localStorage.getItem(k)||"null");return v==null?d:v}catch{return d}}
function saveJson(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}

async function w(a,i,u,t,l=12e3){
if($()){
  const nu=window.Capacitor?.Plugins?.NativeUi;
  if(typeof nu?.httpRequest=="function"){
    const c=await nu.httpRequest({url:i,method:a,headers:u,data:typeof t=="string"?t:t!=null?JSON.stringify(t):void 0,timeout:l});
    return{status:c.status,text:typeof c.data=="string"?c.data:JSON.stringify(c.data)}
  }
  const c=await D.request({url:i,method:a,headers:u,data:t,connectTimeout:l,readTimeout:l}),n=typeof c.data=="string"?c.data:JSON.stringify(c.data);return{status:c.status,text:n}
}
const d=await fetch(i,{method:a,headers:u,body:t,signal:AbortSignal.timeout(l)});
return{status:d.status,text:await d.text()}}

const k=/\.(mp4|m3u8|mkv|webm|mov|avi|ts|flv|m4v|iso|m2ts|strm)$/i;

function parseSpecTags(name,ms){
const tags=[];
if(/\.strm$/i.test(name||""))tags.push("STRM");
if(ms){
  const streams=ms.MediaStreams||[];
  const v=streams.find(st=>st.Type==="Video");
  const au=streams.find(st=>st.Type==="Audio");
  if(v){
    const W=v.Width||0,H=v.Height||0;
    if(W>=3800||H>=2100)tags.push("4K");
    else if(W>=2500||H>=1400)tags.push("2K");
    else if(W>=1900||H>=1060)tags.push("1080P");
    else if(W>=1260||H>=700)tags.push("720P");
    const vr=String(v.VideoRangeType||v.VideoRange||"").toLowerCase();
    if(/dovi|dolby/.test(vr))tags.push("杜比视界");
    else if(/hdr10\+|hdr10plus/.test(vr))tags.push("HDR10+");
    else if(/hdr|hlg|pq/.test(vr))tags.push("HDR");
    const vc=String(v.Codec||"").toLowerCase();
    if(vc==="hevc"||vc==="h265")tags.push("HEVC");
    else if(vc==="av1")tags.push("AV1");
    if(v.RealFrameRate>=50||v.AverageFrameRate>=50)tags.push("60fps")}
  if(au){
    const ac=String(au.Codec||"").toLowerCase(),ap=String(au.Profile||"").toLowerCase();
    if(/atmos|truehd|dts|eac3|ac3/.test(ac+" "+ap))tags.push("杜比音效")}
  if(ms.Bitrate>0)tags.push(`${(ms.Bitrate/1e6).toFixed(1)}M`)}
const q=parseQuality(name||"");
if(q){if(!tags.includes(q.label))tags.unshift(q.label);for(const sp of q.specs||[])if(!tags.includes(sp))tags.push(sp)}
return[...new Set(tags)].slice(0,4)}

function cleanTitleForTmdb(filename){
  const base=String(filename||"").replace(/\.[a-z0-9]{2,4}$/i,"").replace(/[._]+/g," ");
  const ym=/\b(19\d\d|20\d\d)\b/.exec(base);
  const year=ym?ym[1]:"";
  const cut=base.replace(/\b(2160p|1080p|720p|4k|uhd|hdr10\+?|hdr|dv|dovi|remux|bluray|blu-ray|web-?dl|webrip|hevc|x265|h265|x264|h264|atmos|truehd|dts|ddp|aac|s\d{1,2}e\d{1,2}).*$/i,"").replace(/\b(19\d\d|20\d\d)\b/g,"").replace(/[\[\]()（）【】]/g," ").replace(/\s+/g," ").trim();
  return{query:cut||base.trim(),year}}

async function lookupTmdb(filename,tmdbKey,customQuery){
  if(!tmdbKey)return null;
  const cache=loadJson(LS_TMDB,{});
  const key=customQuery?`q:${customQuery}`:`f:${filename}`;
  if(!customQuery&&cache[key])return cache[key];
  const{query,year}=customQuery?{query:customQuery,year:""}:cleanTitleForTmdb(filename);
  if(!query)return null;
  const url=`https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(tmdbKey)}&language=zh-CN&query=${encodeURIComponent(query)}${year?`&year=${year}`:""}`;
  const res=await w("GET",url,{Accept:"application/json"},void 0,8e3);
  if(res.status>=400)return null;
  const list=(JSON.parse(res.text).results||[]).filter(it=>it.media_type==="movie"||it.media_type==="tv");
  const hit=list[0];
  if(!hit)return null;
  const meta={
    title:hit.title||hit.name||query,
    poster:hit.poster_path?`https://image.tmdb.org/t/p/w342${hit.poster_path}`:"",
    year:String(hit.release_date||hit.first_air_date||"").slice(0,4),
    rating:hit.vote_average?Number(hit.vote_average).toFixed(1):"",
    overview:String(hit.overview||"").slice(0,180)
  };
  cache[`f:${filename}`]=meta;
  const keys=Object.keys(cache);
  if(keys.length>400)keys.slice(0,keys.length-400).forEach(k0=>delete cache[k0]);
  saveJson(LS_TMDB,cache);
  return meta}

async function resolveStrmUrl(item,server){
  const headers=server.type==="webdav"&&server.user?{Authorization:I(server)}:{};
  const r=await w("GET",item.rawUrl,headers,void 0,8e3);
  if(r.status>=400)throw new Error(`读取 .strm 失败（HTTP ${r.status}）`);
  const line=String(r.text||"").split(/\r?\n/).map(l=>l.trim()).find(l=>l&&!l.startsWith("#"));
  if(!line)throw new Error(".strm 文件中未包含有效播放地址");
  try{return new URL(line,item.rawUrl).href}catch{return line}}

async function U(a,i){
const t=a.url.trim().replace(/\/+$/,"")+(i?"/"+i.replace(/^\/+/,"").replace(/\/+$/,""):"")+"/",reqPath=new URL(t).pathname.replace(/\/+$/,""),l=await w("PROPFIND",t,{Depth:"1",Authorization:I(a),"Content-Type":"application/xml; charset=utf-8"},'<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getcontenttype/></d:prop></d:propfind>');
if(l.status>=400)throw new Error(`WebDAV 返回 HTTP ${l.status}`);
const d=new DOMParser().parseFromString(l.text,"application/xml"),c=Array.from(d.getElementsByTagNameNS("*","response")),n=[];
const tmdbCache=loadJson(LS_TMDB,{});
for(const p of c){
  const o=p.getElementsByTagNameNS("*","href")[0]?.textContent?.trim()??"";
  let hp="";
  try{hp=decodeURIComponent(new URL(o,t).pathname).replace(/\/+$/,"")}catch{hp=decodeURIComponent(o).replace(/\/+$/,"")}
  if(!hp||hp===decodeURIComponent(reqPath))continue;
  const h=p.getElementsByTagNameNS("*","collection").length>0;
  let m=hp.split("/").pop()??"";
  if(!m)continue;
  const g=Number(p.getElementsByTagNameNS("*","getcontentlength")[0]?.textContent??0),f=i?`${i.replace(/\/+$/,"")}/${m}`:m;
  if(h)n.push({name:m,path:f,isDir:!0,serverName:a.label||a.url});
  else if(k.test(m)){
    const v=t+encodeURIComponent(m),isStrm=/\.strm$/i.test(m),tm=tmdbCache[`f:${m}`]||null;
    n.push({name:m,displayName:tm?.title||m,poster:tm?.poster||"",year:tm?.year||"",rating:tm?.rating||"",overview:tm?.overview||"",path:f,isDir:!1,isStrm,size:g,playUrl:v,rawUrl:v,specs:parseSpecTags(m),server:a,serverName:a.label||"WebDAV"})}}
return n.sort((p,o)=>Number(o.isDir)-Number(p.isDir)||p.name.localeCompare(o.name))}

async function P(a,i=""){
const u=a.url.trim().replace(/\/+$/,"");
if(a.user&&a.pass){
  const t=await w("POST",`${u}/Users/AuthenticateByName`,{"Content-Type":"application/json","X-Emby-Authorization":'MediaBrowser Client="CineVault", Device="CineVault", DeviceId="cinevault-client", Version="2.7.0"'},JSON.stringify({Username:a.user,Pw:a.pass}));
  if(t.status>=400)throw new Error(`登录失败：HTTP ${t.status}`);
  const l=JSON.parse(t.text),d=l.AccessToken??"",c=l.User?.Id??"",n=await w("GET",`${u}/Items?ParentId=${encodeURIComponent(i||c)}&api_key=${encodeURIComponent(d)}&Fields=Path,MediaSources,Overview,ProductionYear,CommunityRating,UserData&IncludeItemTypes=Movie,Series,Episode,Folder,Video&SortBy=SortName`,{});
  if(n.status>=400)throw new Error(`Jellyfin 返回 HTTP ${n.status}`);
  return(JSON.parse(n.text).Items??[]).map(o=>{
    const ms=o.MediaSources?.[0],msId=ms?.Id||o.Id,rawUrl=`${u}/Videos/${o.Id}/stream?static=true&MediaSourceId=${encodeURIComponent(msId)}&api_key=${encodeURIComponent(d)}`;
    const container=String(ms?.Container||"").toLowerCase(),vCodec=String(ms?.MediaStreams?.find(st=>st.Type==="Video")?.Codec||"").toLowerCase(),aCodec=String(ms?.MediaStreams?.find(st=>st.Type==="Audio")?.Codec||"").toLowerCase();
    const webDirect=(container==="mp4"||container==="m4v"||container==="mov")&&(!vCodec||vCodec==="h264"||vCodec==="hevc")&&(!aCodec||aCodec==="aac"||aCodec==="mp3");
    const hlsUrl=`${u}/Videos/${o.Id}/master.m3u8?MediaSourceId=${encodeURIComponent(msId)}&VideoCodec=h264,hevc&AudioCodec=aac,mp3&TranscodingMaxAudioChannels=2&api_key=${encodeURIComponent(d)}`;
    const poster=o.ImageTags?.Primary?`${u}/Items/${o.Id}/Images/Primary?maxWidth=400&tag=${encodeURIComponent(o.ImageTags.Primary)}&api_key=${encodeURIComponent(d)}`:"";
    const ud=o.UserData||{},resumeSec=ud.PlaybackPositionTicks?Math.round(ud.PlaybackPositionTicks/1e7):0,durSec=o.RunTimeTicks?Math.round(o.RunTimeTicks/1e7):0;
    const nasMeta=o.IsFolder?null:{type:a.type,baseUrl:u,token:d,userId:c,itemId:o.Id,mediaSourceId:msId,resumeSec};
    return{
      name:o.Name,displayName:o.Name,path:o.Id,isDir:!!o.IsFolder,size:ms?.Size||0,
      playUrl:o.IsFolder?void 0:(webDirect?rawUrl:hlsUrl),rawUrl:o.IsFolder?void 0:rawUrl,
      specs:o.IsFolder?[]:parseSpecTags(o.Name,ms),poster,year:o.ProductionYear?String(o.ProductionYear):"",
      rating:o.CommunityRating?Number(o.CommunityRating).toFixed(1):"",overview:String(o.Overview||"").slice(0,160),
      played:!!ud.Played,resumeSec,durSec,nasMeta,server:a,serverName:a.label||a.type.toUpperCase()}})}
throw new Error("请先填写 NAS 用户名和密码")}

function openExternal(url,title){
if(window.__cvCinemaTools&&typeof window.__cvCinemaTools.openExternalMenu==="function"){
  window.__cvCinemaTools.openExternalMenu({url,title});
  return}
const isAnd=/Android/i.test(navigator.userAgent||""),isIOS=/iP(hone|od|ad)/i.test(navigator.userAgent||"");
if(isAnd){window.location.href=`intent:${url}#Intent;type=video/*;end`;return}
if(isIOS){window.location.href=`infuse://x-callback-url/play?url=${encodeURIComponent(url)}`;return}
window.location.href=`vlc://${url}`}

function R(){
const a=T(),{settings:i,updateSettings:u}=A();
const initServers=()=>{
  const saved=loadJson(LS_SERVERS,[]);
  if(Array.isArray(saved)&&saved.length)return saved;
  if(i.nasUrl)return[{id:"nas_default",label:i.nasType==="webdav"?"默认 WebDAV":i.nasType.toUpperCase(),type:i.nasType||"webdav",url:i.nasUrl,user:i.nasUser||"",pass:i.nasPass||""}];
  return[]};
const[servers,setServers]=N.useState(initServers);
const[activeId,setActiveId]=N.useState(()=>initServers()[0]?.id||"");
const[t,l]=N.useState(()=>initServers()[0]||{id:"",label:"",type:i.nasType||"webdav",url:i.nasUrl||"",user:i.nasUser||"",pass:i.nasPass||""});
const[d,c]=N.useState([]),[n,p]=N.useState([]),[o,h]=N.useState(!1),[m,g]=N.useState(!1);
const[viewMode,setViewMode]=N.useState("wall");
const[auditOpen,setAuditOpen]=N.useState(!1);
const[rematchItem,setRematchItem]=N.useState(null);
const[rematchQuery,setRematchQuery]=N.useState("");
const[tmdbBusy,setTmdbBusy]=N.useState(!1);

const f=async(e,r)=>e.type==="webdav"?U(e,r):P(e,r);

const saveServerProfile=(e)=>{
  const id=e.id||("nas_"+Math.random().toString(36).slice(2,8));
  const rec={id,label:(e.label||"").trim()||(e.type==="webdav"?"WebDAV":e.type==="jellyfin"?"Jellyfin":"Emby"),type:e.type,url:e.url.trim().replace(/\/+$/,""),user:e.user.trim(),pass:e.pass};
  const next=[rec,...servers.filter(sv=>sv.id!==id&&sv.url!==rec.url)];
  setServers(next),saveJson(LS_SERVERS,next),setActiveId(id),l(rec);
  u({nasType:rec.type,nasUrl:rec.url,nasUser:rec.user,nasPass:rec.pass});
  return rec};

const deleteServerProfile=(id)=>{
  const next=servers.filter(sv=>sv.id!==id);
  setServers(next),saveJson(LS_SERVERS,next);
  if(activeId===id){const f0=next[0]||{id:"",label:"",type:"webdav",url:"",user:"",pass:""};setActiveId(f0.id),l(f0)}};

const v=async(override)=>{
  const src=override||t;
  const e={...src,url:(src.url||"").trim().replace(/\/+$/,""),user:(src.user||"").trim()};
  if(!e.url)return x("请填写 NAS 地址");
  h(!0);
  try{
    const rec=saveServerProfile(e);
    const r=await f(rec,"");
    c(r),p([{name:rec.label+" · 根目录",path:"",server:rec}]),g(!0),x(`连接成功，共 ${r.length} 项`)}
  catch(r){x(r.message||"连接失败")}
  finally{h(!1)}};

const loadAllWall=async()=>{
  if(!servers.length)return x("请先保存至少一台 NAS / 媒体服务器");
  h(!0);
  try{
    const settled=await Promise.allSettled(servers.map(sv=>f(sv,"")));
    const merged=[];
    let okCnt=0;
    settled.forEach(st=>{if(st.status==="fulfilled"){okCnt++;merged.push(...st.value)}});
    c(merged),p([{name:`全部服务器聚合（${okCnt}/${servers.length}）`,path:""}]),g(!0),x(`已聚合 ${okCnt} 台服务器，共 ${merged.length} 项`)}
  catch(e){x(e.message||"聚合失败")}
  finally{h(!1)}};

const S=async(item)=>{
  const sv=item.server||t;
  h(!0);
  try{
    const y=await f({...sv,url:sv.url.trim().replace(/\/+$/,"")},item.path);
    c(y),p(j=>[...j,{name:item.displayName||item.name,path:item.path,server:sv}]),g(!0)}
  catch(y){x(y.message||"读取失败")}
  finally{h(!1)}};

const C=async idx=>{
  const r=n[idx];
  if(!r||!r.server)return loadAllWall();
  h(!0);
  try{
    const y=await f({...r.server,url:r.server.url.trim().replace(/\/+$/,"")},r.path);
    c(y),p(j=>j.slice(0,idx+1))}
  catch(y){x(y.message||"读取失败")}
  finally{h(!1)}};

const playItem=async(e)=>{
  let url=e.playUrl;
  if(!url)return;
  if(e.isStrm){
    x("正在解析 .strm 直链…");
    try{url=await resolveStrmUrl(e,e.server||t)}catch(err){return x(err.message||".strm 解析失败")}}
  a("/play/local/local/0/0",{state:{direct:{url,title:e.displayName||e.name,epName:e.serverName||"NAS 片库",hideDanmaku:!0,nasMeta:e.nasMeta||null,resumeSec:e.resumeSec||0}}})};

const enrichWithTmdb=async()=>{
  const key=(i.tmdbKey||"").trim();
  if(!key)return x("请先在「我的 → 设置」中填写 TMDB API Key");
  const targets=d.filter(it=>!it.isDir&&!it.poster).slice(0,24);
  if(!targets.length)return x("当前目录已全部匹配海报");
  setTmdbBusy(!0);
  let matched=0;
  const copy=d.slice();
  for(const item of targets){
    try{
      const meta=await lookupTmdb(item.name,key);
      if(meta){
        matched++;
        const idx=copy.findIndex(x0=>x0.path===item.path);
        if(idx>=0)copy[idx]={...copy[idx],displayName:meta.title,poster:meta.poster,year:meta.year,rating:meta.rating,overview:meta.overview}}}
    catch{}}
  c(copy),setTmdbBusy(!1),x(`TMDB 匹配完成：补全 ${matched}/${targets.length} 部海报`)};

const doRematch=async()=>{
  if(!rematchItem)return;
  const key=(i.tmdbKey||"").trim();
  if(!key)return x("请先在设置页填写 TMDB API Key");
  setTmdbBusy(!0);
  try{
    const meta=await lookupTmdb(rematchItem.name,key,rematchQuery.trim());
    if(!meta)return x("未找到匹配影片，换个关键词试试");
    c(prev=>prev.map(it=>it.path===rematchItem.path?{...it,displayName:meta.title,poster:meta.poster,year:meta.year,rating:meta.rating,overview:meta.overview}:it));
    setRematchItem(null),x(`已重新匹配：${meta.title}`)}
  finally{setTmdbBusy(!1)}};

const missingPosters=d.filter(it=>!it.isDir&&!it.poster);

return s.jsxs("div",{className:"page",children:[
  s.jsxs("header",{className:"page-head",children:[
    s.jsx("button",{className:"icon-btn",onClick:()=>a(-1),"aria-label":"返回",children:s.jsx(b,{name:"back",size:19})}),
    s.jsxs("div",{className:"page-head__copy",children:[
      s.jsxs("div",{className:"eyebrow",children:[s.jsx("span",{className:"sec-dot"}),"NETWORK STORAGE & POSTER WALL"]}),
      s.jsx("h1",{children:"NAS 影库海报墙"}),
      s.jsx("p",{children:"多台 WebDAV / AList (.strm) / Jellyfin / Emby 统一海报墙，支持进度回写与原盘外播。"})]})]}),
  servers.length>0?s.jsxs("div",{className:"chips",style:{marginBottom:12,flexWrap:"wrap"},children:[
    servers.map(sv=>s.jsxs("button",{className:`chip ${activeId===sv.id?"active":""}`,onClick:()=>{setActiveId(sv.id),l(sv),void v(sv)},children:[sv.label," · ",sv.type.toUpperCase()]},sv.id)),
    servers.length>1?s.jsx("button",{className:"chip",onClick:()=>void loadAllWall(),children:"全部聚合"}):null,
    s.jsx("button",{className:"chip",onClick:()=>{setActiveId(""),l({id:"",label:"",type:"webdav",url:"",user:"",pass:""})},children:"+ 新增服务器"})]}):null,
  s.jsxs("div",{className:"glass-panel",style:{padding:16,marginBottom:14},children:[
    s.jsxs("div",{className:"field",children:[
      s.jsx("label",{children:"协议"}),
      s.jsx("div",{className:"chips",style:{flexWrap:"wrap"},children:["webdav","jellyfin","emby"].map(e=>s.jsx("button",{className:`chip ${t.type===e?"active":""}`,onClick:()=>l({...t,type:e}),children:e==="webdav"?"WebDAV / AList (.strm)":e==="jellyfin"?"Jellyfin":"Emby"},e))})]}),
    s.jsxs("div",{className:"row",style:{gap:10},children:[
      s.jsxs("div",{className:"field",style:{width:"34%"},children:[s.jsx("label",{children:"备注名称"}),s.jsx("input",{className:"input",placeholder:"客厅 NAS",value:t.label||"",onChange:e=>l({...t,label:e.target.value})})]}),
      s.jsxs("div",{className:"field grow",children:[s.jsx("label",{children:"服务器地址"}),s.jsx("input",{className:"input",placeholder:t.type==="webdav"?"https://nas.example.com/dav":"http://192.168.1.10:8096",value:t.url,autoCapitalize:"off",autoCorrect:"off",onChange:e=>l({...t,url:e.target.value})})]})]}),
    s.jsxs("div",{className:"row",style:{gap:10},children:[
      s.jsxs("div",{className:"field grow",children:[s.jsx("label",{children:t.type==="webdav"?"用户名":"账号"}),s.jsx("input",{className:"input",value:t.user,autoCapitalize:"off",onChange:e=>l({...t,user:e.target.value})})]}),
      s.jsxs("div",{className:"field grow",children:[s.jsx("label",{children:"密码"}),s.jsx("input",{className:"input",type:"password",value:t.pass,onChange:e=>l({...t,pass:e.target.value})})]})]}),
    s.jsxs("div",{className:"row",style:{gap:8},children:[
      s.jsx("button",{className:"btn btn-primary grow",onClick:()=>void v(),disabled:o,children:o?"连接中…":m?"保存并刷新":"保存并连接"}),
      t.id?s.jsx("button",{className:"btn btn-ghost",style:{color:"#ffb4b4"},onClick:()=>deleteServerProfile(t.id),children:"删除"}):null]}),
    s.jsx("div",{className:"hint",style:{marginTop:8},children:"Jellyfin / Emby 自动同步海报、已看状态与播放进度回写；WebDAV / AList 支持 .strm 直链及可选 TMDB 海报补全。"})]}),
  n.length>0?s.jsxs("div",{className:"row between",style:{marginBottom:12,gap:8,flexWrap:"wrap"},children:[
    s.jsx("div",{className:"chips",style:{margin:0},children:n.map((e,r)=>s.jsx("button",{className:`chip ${r===n.length-1?"active":""}`,onClick:()=>void C(r),children:e.name},r))}),
    s.jsxs("div",{className:"row",style:{gap:6},children:[
      s.jsx("button",{className:`chip ${viewMode==="wall"?"active":""}`,onClick:()=>setViewMode("wall"),children:"海报墙"}),
      s.jsx("button",{className:`chip ${viewMode==="list"?"active":""}`,onClick:()=>setViewMode("list"),children:"列表"}),
      missingPosters.length>0?s.jsx("button",{className:"chip",disabled:tmdbBusy,onClick:()=>void enrichWithTmdb(),children:tmdbBusy?"刮削中…":`TMDB 补全(${missingPosters.length})`}):null,
      missingPosters.length>0?s.jsx("button",{className:"chip",onClick:()=>setAuditOpen(o0=>!o0),children:"待匹配体检"}):null]})]}):null,
  auditOpen&&missingPosters.length>0?s.jsxs("div",{className:"glass-panel",style:{padding:14,marginBottom:14},children:[
    s.jsxs("div",{className:"row between",style:{marginBottom:8},children:[
      s.jsx("b",{children:`待处理海报（${missingPosters.length} 部）`}),
      s.jsx("button",{className:"btn btn-ghost btn-sm",onClick:()=>setAuditOpen(!1),children:"收起"})]}),
    missingPosters.slice(0,12).map(it=>s.jsxs("div",{className:"row between",style:{padding:"6px 0",borderTop:"1px solid rgba(255,255,255,.06)",gap:8},children:[
      s.jsx("span",{className:"ellipsis grow",style:{fontSize:12.5},children:it.name}),
      s.jsx("button",{className:"btn btn-ghost btn-sm",onClick:()=>{setRematchItem(it),setRematchQuery(cleanTitleForTmdb(it.name).query)},children:"手动匹配"})]},it.path))]}):null,
  rematchItem?s.jsxs("div",{className:"glass-panel",style:{padding:14,marginBottom:14},children:[
    s.jsx("div",{style:{fontSize:13,fontWeight:600,marginBottom:8},children:`重新匹配海报：${rematchItem.name}`}),
    s.jsxs("div",{className:"row",style:{gap:8},children:[
      s.jsx("input",{className:"input grow",value:rematchQuery,placeholder:"输入中文/英文片名",onChange:e=>setRematchQuery(e.target.value)}),
      s.jsx("button",{className:"btn btn-primary btn-sm",disabled:tmdbBusy,onClick:()=>void doRematch(),children:"匹配"}),
      s.jsx("button",{className:"btn btn-ghost btn-sm",onClick:()=>setRematchItem(null),children:"取消"})]})]}):null,
  o?s.jsxs("div",{className:"empty",children:[s.jsx("div",{className:"spinner",style:{margin:"0 auto 10px"}}),"读取中…"]}):
  m&&d.length===0?s.jsx("div",{className:"empty",children:"这个目录里没有视频文件"}):
  viewMode==="wall"?s.jsx("div",{className:"grid-3",style:{gap:12},children:d.map(e=>s.jsxs("div",{className:"vod-card",style:{position:"relative",textAlign:"left"},children:[
    s.jsxs("button",{style:{width:"100%",textAlign:"left",display:"flex",flexDirection:"column"},onClick:()=>{e.isDir?void S(e):void playItem(e)},children:[
      s.jsxs("div",{style:{position:"relative",width:"100%",aspectRatio:"2/3",borderRadius:12,overflow:"hidden",background:"rgba(255,255,255,.06)",display:"flex",alignItems:"center",justifyContent:"center"},children:[
        e.poster?s.jsx("img",{src:e.poster,alt:e.displayName||e.name,loading:"lazy",style:{width:"100%",height:"100%",objectFit:"cover"}}):
        s.jsxs("div",{style:{display:"flex",flexDirection:"column",alignItems:"center",gap:8,padding:10,textAlign:"center",color:"#9aa5b8"},children:[
          s.jsx(b,{name:e.isDir?"nas":"play",size:28}),
          s.jsx("span",{style:{fontSize:11,lineHeight:1.35,wordBreak:"break-word"},children:(e.displayName||e.name).slice(0,24)})]}),
        e.played?s.jsx("span",{style:{position:"absolute",top:6,left:6,padding:"2px 6px",borderRadius:6,background:"rgba(7,9,15,.84)",color:"#8ee6b0",fontSize:10,fontWeight:600},children:"已看"}):null,
        e.rating?s.jsx("span",{style:{position:"absolute",top:6,right:6,padding:"2px 6px",borderRadius:6,background:"rgba(7,9,15,.84)",color:"#fff",fontSize:10,fontWeight:600},children:e.rating}):null,
        e.resumeSec>5&&e.durSec>0?s.jsx("div",{style:{position:"absolute",left:0,right:0,bottom:0,height:3,background:"rgba(255,255,255,.2)"},children:s.jsx("div",{style:{height:"100%",background:"#fff",width:`${Math.min(100,Math.round(e.resumeSec/e.durSec*100))}%`}})}):null]}),
      s.jsx("span",{className:"name",style:{marginTop:6},children:e.displayName||e.name}),
      s.jsx("span",{className:"meta",children:[e.year,e.specs?.[0],e.size?E(e.size):""].filter(Boolean).join(" · ")})]}),
    !e.isDir&&e.rawUrl?s.jsx("button",{className:"ping-btn",style:{position:"absolute",right:6,bottom:44,padding:"3px 7px",fontSize:10.5,background:"rgba(7,9,15,.84)"},onClick:ev=>{ev.stopPropagation(),openExternal(e.rawUrl,e.displayName||e.name)},children:"外播"}):null]},e.path+e.serverName))}):
  s.jsx("div",{className:"list",children:d.map(e=>s.jsxs("div",{className:"list-item",style:{width:"100%",textAlign:"left",gap:10},children:[
    s.jsxs("button",{className:"row grow",style:{minWidth:0,textAlign:"left"},onClick:()=>{e.isDir?void S(e):void playItem(e)},children:[
      s.jsx(b,{name:e.isDir?"nas":"play",size:18}),
      s.jsxs("span",{className:"grow",style:{minWidth:0},children:[
        s.jsx("span",{className:"ellipsis",style:{display:"block",fontWeight:500},children:e.displayName||e.name}),
        !e.isDir&&(e.size||e.specs?.length||e.played)?s.jsxs("span",{className:"row",style:{gap:5,flexWrap:"wrap",marginTop:3},children:[
          e.played?s.jsx("span",{className:"tag tag--good",children:"已看"}):null,
          e.size?s.jsx("span",{className:"faint",children:E(e.size)}):null,
          (e.specs||[]).map(sp=>s.jsx("span",{className:`tag ${sp==="4K"||sp==="原盘"||sp==="STRM"?"tag--accent":sp==="杜比视界"||sp==="杜比音效"?"tag--dv":sp==="HDR"||sp==="HDR10+"?"tag--hdr":"tag--good"}`,children:sp},sp))]}):null]}),
      e.isDir?s.jsx(b,{name:"chevron",size:16}):null]}),
    !e.isDir&&e.rawUrl?s.jsx("button",{className:"ping-btn",onClick:()=>openExternal(e.rawUrl,e.displayName||e.name),title:"用专业影院播放器打开（Infuse / VisionMPV / VLC / MX / Kodi）",children:"外播"}):null]},e.path+e.serverName))})]})}
export{R as default};
