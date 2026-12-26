import{aG as $,aH as D,u as T,b as A,r as N,j as s,I as b,ax as E,t as x}from"./index-LbQbQm_Y.js?v=260";
import{q as parseQuality}from"./quality-CYgpYXzP.js?v=260";
function I(a){return`Basic ${btoa(`${a.user}:${a.pass}`)}`}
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
const k=/\.(mp4|m3u8|mkv|webm|mov|avi|ts|flv|m4v|iso|m2ts)$/i;
function parseSpecTags(name,ms){
const tags=[];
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
async function U(a,i){
const t=a.url.trim().replace(/\/+$/,"")+(i?"/"+i.replace(/^\/+/,"").replace(/\/+$/,""):"")+"/",reqPath=new URL(t).pathname.replace(/\/+$/,""),l=await w("PROPFIND",t,{Depth:"1",Authorization:I(a),"Content-Type":"application/xml; charset=utf-8"},'<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getcontenttype/></d:prop></d:propfind>');
if(l.status>=400)throw new Error(`WebDAV 返回 HTTP ${l.status}`);
const d=new DOMParser().parseFromString(l.text,"application/xml"),c=Array.from(d.getElementsByTagNameNS("*","response")),n=[];
for(const p of c){
  const o=p.getElementsByTagNameNS("*","href")[0]?.textContent?.trim()??"";
  let hp="";
  try{hp=decodeURIComponent(new URL(o,t).pathname).replace(/\/+$/,"")}catch{hp=decodeURIComponent(o).replace(/\/+$/,"")}
  if(!hp||hp===decodeURIComponent(reqPath))continue;
  const h=p.getElementsByTagNameNS("*","collection").length>0;
  let m=hp.split("/").pop()??"";
  if(!m)continue;
  const g=Number(p.getElementsByTagNameNS("*","getcontentlength")[0]?.textContent??0),f=i?`${i.replace(/\/+$/,"")}/${m}`:m;
  if(h)n.push({name:m,path:f,isDir:!0});
  else if(k.test(m)){const v=t+encodeURIComponent(m);n.push({name:m,path:f,isDir:!1,size:g,playUrl:v,rawUrl:v,specs:parseSpecTags(m)})}}
return n.sort((p,o)=>Number(o.isDir)-Number(p.isDir)||p.name.localeCompare(o.name))}
async function P(a,i=""){
const u=a.url.trim().replace(/\/+$/,"");
if(a.user&&a.pass){
  const t=await w("POST",`${u}/Users/AuthenticateByName`,{"Content-Type":"application/json","X-Emby-Authorization":'MediaBrowser Client="CineVault", Device="CineVault", DeviceId="cinevault-client", Version="1.4.0"'},JSON.stringify({Username:a.user,Pw:a.pass}));
  if(t.status>=400)throw new Error(`登录失败：HTTP ${t.status}`);
  const l=JSON.parse(t.text),d=l.AccessToken??"",c=l.User?.Id??"",n=await w("GET",`${u}/Items?ParentId=${encodeURIComponent(i||c)}&api_key=${encodeURIComponent(d)}&Fields=Path,MediaSources&IncludeItemTypes=Movie,Series,Episode,Folder,Video&SortBy=SortName`,{});
  if(n.status>=400)throw new Error(`Jellyfin 返回 HTTP ${n.status}`);
  return(JSON.parse(n.text).Items??[]).map(o=>{
    const ms=o.MediaSources?.[0],msId=ms?.Id||o.Id,rawUrl=`${u}/Videos/${o.Id}/stream?static=true&MediaSourceId=${encodeURIComponent(msId)}&api_key=${encodeURIComponent(d)}`;
    const container=String(ms?.Container||"").toLowerCase(),vCodec=String(ms?.MediaStreams?.find(st=>st.Type==="Video")?.Codec||"").toLowerCase(),aCodec=String(ms?.MediaStreams?.find(st=>st.Type==="Audio")?.Codec||"").toLowerCase();
    const webDirect=(container==="mp4"||container==="m4v"||container==="mov")&&(!vCodec||vCodec==="h264"||vCodec==="hevc")&&(!aCodec||aCodec==="aac"||aCodec==="mp3");
    const hlsUrl=`${u}/Videos/${o.Id}/master.m3u8?MediaSourceId=${encodeURIComponent(msId)}&VideoCodec=h264,hevc&AudioCodec=aac,mp3&TranscodingMaxAudioChannels=2&api_key=${encodeURIComponent(d)}`;
    return{name:o.Name,path:o.Id,isDir:!!o.IsFolder,size:ms?.Size||0,playUrl:o.IsFolder?void 0:(webDirect?rawUrl:hlsUrl),rawUrl:o.IsFolder?void 0:rawUrl,specs:o.IsFolder?[]:parseSpecTags(o.Name,ms)}})}
throw new Error("请先填写 NAS 用户名和密码")}
function openExternal(url){
const isAnd=/Android/i.test(navigator.userAgent||""),isIOS=/iP(hone|od|ad)/i.test(navigator.userAgent||"");
if(isAnd){window.location.href=`intent:${url}#Intent;type=video/*;end`;return}
if(isIOS){window.location.href=`vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(url)}`;return}
window.location.href=`vlc://${url}`}
function R(){
const a=T(),{settings:i,updateSettings:u}=A(),[t,l]=N.useState({type:i.nasType,url:i.nasUrl,user:i.nasUser,pass:i.nasPass}),[d,c]=N.useState([]),[n,p]=N.useState([]),[o,h]=N.useState(!1),[m,g]=N.useState(!1),f=async(e,r)=>e.type==="webdav"?U(e,r):P(e,r),v=async()=>{
const e={type:t.type,url:t.url.trim().replace(/\/+$/,""),user:t.user.trim(),pass:t.pass};
if(!e.url)return x("请填写 NAS 地址");
h(!0);
try{const r=await f(e,"");c(r),p([{name:"根目录",path:""}]),g(!0),u({nasType:e.type,nasUrl:e.url,nasUser:e.user,nasPass:e.pass}),x(`连接成功，共 ${r.length} 项`)}
catch(r){x(r.message||"连接失败")}
finally{h(!1)}},S=async(e,r)=>{
h(!0);
try{const y=await f({...t,url:t.url.trim().replace(/\/+$/,"")},e);c(y),p(j=>[...j,{name:r,path:e}]),g(!0)}
catch(y){x(y.message||"读取失败")}
finally{h(!1)}},C=async e=>{
const r=n[e];
h(!0);
try{const y=await f({...t,url:t.url.trim().replace(/\/+$/,"")},r.path);c(y),p(j=>j.slice(0,e+1))}
catch(y){x(y.message||"读取失败")}
finally{h(!1)}};
return s.jsxs("div",{className:"page",children:[s.jsxs("header",{className:"page-head",children:[s.jsx("button",{className:"icon-btn",onClick:()=>a(-1),"aria-label":"返回",children:s.jsx(b,{name:"back",size:19})}),s.jsxs("div",{className:"page-head__copy",children:[s.jsxs("div",{className:"eyebrow",children:[s.jsx("span",{className:"sec-dot"}),"NETWORK STORAGE"]}),s.jsx("h1",{children:"NAS 片库"}),s.jsx("p",{children:"连接家里的 WebDAV / Alist / Jellyfin / Emby，直接串流播放 4K 原盘 / HDR / 杜比。"})]})]}),s.jsxs("div",{className:"glass-panel",style:{padding:16,marginBottom:14},children:[s.jsxs("div",{className:"field",children:[s.jsx("label",{children:"协议"}),s.jsx("div",{className:"chips",children:["webdav","jellyfin","emby"].map(e=>s.jsx("button",{className:`chip ${t.type===e?"active":""}`,onClick:()=>l({...t,type:e}),children:e==="webdav"?"WebDAV / Alist":e==="jellyfin"?"Jellyfin":"Emby"},e))})]}),s.jsxs("div",{className:"field",children:[s.jsx("label",{children:"服务器地址"}),s.jsx("input",{className:"input",placeholder:t.type==="webdav"?"https://nas.example.com/dav":"http://192.168.1.10:8096",value:t.url,autoCapitalize:"off",autoCorrect:"off",onChange:e=>l({...t,url:e.target.value})}),s.jsx("div",{className:"hint",children:"Jellyfin / Emby 自动识别 4K/HDR/杜比音轨并按端适配转码；WebDAV / Alist 支持直连播放与外部播放器拉起原盘。"})]}),s.jsxs("div",{className:"row",style:{gap:10},children:[s.jsxs("div",{className:"field grow",children:[s.jsx("label",{children:t.type==="webdav"?"用户名":"账号"}),s.jsx("input",{className:"input",value:t.user,autoCapitalize:"off",onChange:e=>l({...t,user:e.target.value})})]}),s.jsxs("div",{className:"field grow",children:[s.jsx("label",{children:"密码"}),s.jsx("input",{className:"input",type:"password",value:t.pass,onChange:e=>l({...t,pass:e.target.value})})]})]}),s.jsx("button",{className:"btn btn-primary btn-block",onClick:()=>void v(),disabled:o,children:o?"连接中…":m?"重新连接":"连接 NAS"}),s.jsx("div",{className:"hint",style:{marginTop:8},children:"浏览器访问需服务器允许 CORS；iOS / Android App 内走原生网络不受限制。遇到 MKV 原盘或 TrueHD/DTS 音轨可点右侧「外播」唤起 VLC / Infuse / MX / Kodi。"})]}),n.length>0?s.jsx("div",{className:"chips",style:{marginBottom:12},children:n.map((e,r)=>s.jsx("button",{className:`chip ${r===n.length-1?"active":""}`,onClick:()=>void C(r),children:e.name},r))}):null,o?s.jsxs("div",{className:"empty",children:[s.jsx("div",{className:"spinner",style:{margin:"0 auto 10px"}}),"读取中…"]}):m&&d.length===0?s.jsx("div",{className:"empty",children:"这个目录里没有视频文件"}):s.jsx("div",{className:"list",children:d.map(e=>s.jsxs("div",{className:"list-item",style:{width:"100%",textAlign:"left",gap:10},children:[s.jsxs("button",{className:"row grow",style:{minWidth:0,textAlign:"left"},onClick:()=>{e.isDir?S(e.path,e.name):e.playUrl&&a("/play/local/local/0/0",{state:{direct:{url:e.playUrl,title:e.name,epName:"NAS 片库",hideDanmaku:!0}}})},children:[s.jsx(b,{name:e.isDir?"nas":"play",size:18}),s.jsxs("span",{className:"grow",style:{minWidth:0},children:[s.jsx("span",{className:"ellipsis",style:{display:"block",fontWeight:500},children:e.name}),!e.isDir&&(e.size||e.specs?.length)?s.jsxs("span",{className:"row",style:{gap:5,flexWrap:"wrap",marginTop:3},children:[e.size?s.jsx("span",{className:"faint",children:E(e.size)}):null,(e.specs||[]).map(sp=>s.jsx("span",{className:`tag ${sp==="4K"||sp==="原盘"?"tag--accent":sp==="杜比视界"||sp==="杜比音效"?"tag--dv":sp==="HDR"||sp==="HDR10+"?"tag--hdr":"tag--good"}`,children:sp},sp))]}):null]}),e.isDir?s.jsx(b,{name:"chevron",size:16}):null]}),!e.isDir&&e.rawUrl?s.jsx("button",{className:"ping-btn",onClick:()=>openExternal(e.rawUrl),title:"用外部播放器打开（Infuse / VLC / MX / Kodi）",children:"外播"}):null]},e.path))})]})}
export{R as default};
