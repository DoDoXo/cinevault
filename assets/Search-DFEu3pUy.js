import{r as t,j as e,G as ne,u as re,a as le,b as ie,s as oe,i as ce,t as de,c as he,d as U,f as me,m as V,I as u,P as ue}from"./index-LbQbQm_Y.js?v=257";
import{r as F}from"./alts-C2DMXOcl.js?v=257";
import{q as J}from"./quality-CYgpYXzP.js?v=257";
const pe={bendMode:"radial",borderColor:"#000000",borderAlpha:0,borderWidth:.95,outlineColor:"#000000",outlineAlpha:0,outlineWidth:.1,frostMix:1,frostEdge:1,saturation:1.5,refraction:1,bendDepth:.7,bendCurve:12,dispersion:0,magnify:0,light:0,cursorLight:!1,shadow:0},xe="0 16.5px 36px rgba(0, 0, 0, 0.08), 0 26.4px 55.9px rgba(0, 0, 0, 0.08)",Q=.85,p={tintColor:"#282828",tint:.62,borderColor:"#ffffff",borderAlpha:.45,outlineColor:"#000000",outlineAlpha:.17},fe=3,ge={clear:"border border-transparent bg-white/(--glass-card-tint) text-neutral-900 backdrop-blur-(--glass-card-blur) backdrop-saturate-150 dark:border-white/45 dark:bg-[#282828]/(--glass-card-tint-dark) dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900",tinted:""};
function be({children:$,material:w="clear",tint:n,blur:r=fe,live:y=!1,optics:l,className:C="",style:d,...c}){
const j=/(^|\s)!?rounded-/.test(C)?"":"rounded-[28px]",x={"--glass-card-tint":`${Math.min(1,Math.max(0,n??Q))*100}%`,"--glass-card-tint-dark":`${Math.min(1,Math.max(0,n??p.tint))*100}%`,"--glass-card-blur":`${Math.max(0,r)}px`},S=t.useMemo(()=>({...pe,...l,dark:{tintColor:p.tintColor,tint:n??p.tint,borderColor:l?.borderColor??p.borderColor,borderAlpha:l?.borderAlpha??p.borderAlpha,outlineColor:l?.outlineColor??p.outlineColor,outlineAlpha:l?.outlineAlpha??p.outlineAlpha,...l?.dark}}),[l,n]);
return e.jsxs("div",{"data-glass-host":"",className:`${j} ${ge[w]} ${C}`,style:{...x,...d},...c,children:[e.jsx(ne,{material:w,tint:n??Q,blur:r,live:y,swell:!1,optics:S}),e.jsx("span",{"aria-hidden":!0,className:"pointer-events-none absolute inset-0 rounded-[inherit]",style:{zIndex:-2,boxShadow:xe}}),$]})}
const je=["沙丘","流浪地球","三体","奥本海默","繁花","庆余年"];
function ye(){
const $=re(),[w]=le(),n=w.get("wd")||"",{sites:r,searchHistory:y,addSearchHistory:l,clearSearchHistory:C}=ie(),[d,c]=t.useState(n),[j,x]=t.useState([]),[S,T]=t.useState(0),[v,X]=t.useState(0),[K,A]=t.useState(!1),[M,q]=t.useState(!1),[N,Y]=t.useState(!1),[D,Z]=t.useState(0),I=t.useRef(0),z=t.useRef(null),ee=t.useMemo(()=>r.filter(s=>s.enabled).length,[r]),R=t.useMemo(()=>r.filter(s=>s.enabled&&["4K","2K","原盘","蓝光","1080P"].includes(s.quality||"")).length,[r]),P=t.useMemo(()=>new Map(r.map(s=>[s.id,s])),[r]),H=t.useCallback(s=>{
const i=[s.remarks,s.name,s.typeName,...s.alts.map(o=>o.remarks||"")];
let a=J(i.join(" "));
const qMap={"4K":6,"2K":5,"原盘":5,"蓝光":4,"1080P":3};
const f=P.get(s.siteId)?.quality;
if(f&&qMap[f]&&(!a||a.rank<qMap[f]))a={label:f,rank:qMap[f],specs:a?.specs||[]};
for(const o of s.alts){
  const g=P.get(o.siteId),b=J(o.remarks||"");
  b&&(!a||b.rank>a.rank)&&(a=b);
  const gq=g?.quality;
  if(gq&&qMap[gq]&&(!a||a.rank<qMap[gq]))a={label:gq,rank:qMap[gq],specs:a?.specs||[]}}
return a},[P]),E=t.useMemo(()=>{
const s=j.map(a=>({v:a,hd:H(a)}));
return(N?s.filter(a=>a.hd&&a.hd.rank>=3):s).sort((a,h)=>(h.hd?.rank??0)-(a.hd?.rank??0)||h.v.alts.length-a.v.alts.length)},[j,N,H]),k=t.useCallback(async s=>{
const i=s.trim();
if(!i)return;
const a=++I.current,h=oe(r),f=h.filter(m=>!ce(m.id)),o=f.length?f:h;
if(Z(h.length-o.length),A(!0),q(!0),T(0),X(o.length),x([]),o.length===0){A(!1),de("没有启用的片源，请到「我的 → 订阅管理」开启");return}
l(i);
const g=[];
let b=0,pend=0;
const flush=()=>{if(a!==I.current)return;const _=V(g);x(_),F(_)};
const ae=Promise.all(o.map(async m=>{
const G=Date.now();
try{const te=await he(m,i,3400);U(m.id,!0,Date.now()-G);const L=me(te,i);if(L.length&&(g.push(L),a===I.current&&!pend)){pend=window.setTimeout(()=>{pend=0,flush()},120)}}
catch{U(m.id,!1,Date.now()-G)}
finally{b++,a===I.current&&T(b)}}));
if(await Promise.race([ae,new Promise(m=>window.setTimeout(m,4500))]),pend&&(window.clearTimeout(pend),pend=0),a!==I.current)return;
const W=V(g);x(W),F(W),A(!1)},[r,l]);
t.useEffect(()=>{!n&&typeof window<"u"&&window.matchMedia?.("(pointer: fine)").matches&&z.current?.focus()},[n]);
const B=t.useRef("");
t.useEffect(()=>{!n||B.current===n||(B.current=n,c(n),k(n))},[n,k]);
const se=s=>{s?.preventDefault(),k(d)},O=v>0?Math.round(S/v*100):0;
return e.jsxs("div",{className:"page page--narrow",children:[e.jsx("header",{className:"page-head",children:e.jsxs("div",{className:"page-head__copy",children:[e.jsxs("div",{className:"eyebrow",children:[e.jsx("span",{className:"sec-dot"}),"UNIVERSAL SEARCH"]}),e.jsx("h1",{children:"全网聚合搜索"}),e.jsxs("p",{children:["一次并发检索 ",ee," 个片源（含 ",R," 个 1080P/4K 高清源），合并同名影片并按画质与健康度排序。"]})]})}),e.jsxs("form",{className:"search-box search-hero",onSubmit:se,children:[e.jsx("span",{className:"search-box__icon",children:e.jsx(u,{name:"search",size:20})}),e.jsx("input",{ref:z,placeholder:"片名 / 演员 / 关键词",value:d,enterKeyHint:"search",onChange:s=>c(s.target.value),"aria-label":"搜索关键词"}),d?e.jsx("button",{type:"button",className:"icon-btn plain",onClick:()=>c(""),"aria-label":"清空",children:e.jsx(u,{name:"close",size:17})}):null,e.jsx("button",{type:"submit",className:"search-submit",disabled:K||!d.trim(),children:K?"搜索中":"搜索"})]}),e.jsxs("div",{className:"search-tips",style:{marginTop:10,marginBottom:2},children:[e.jsxs("button",{type:"button",className:`chip ${N?"active":""}`,onClick:()=>Y(s=>!s),children:[e.jsx(u,{name:"sparkle",size:12}),"只看 1080P+ / 4K 高清"]}),R>0?e.jsxs("span",{className:"faint",style:{alignSelf:"center"},children:["已接入 ",R," 个高清源"]}):null]}),K?e.jsxs("div",{className:"search-status",children:[e.jsx("div",{className:"spinner"}),e.jsxs("div",{className:"grow",children:[e.jsxs("div",{children:["正在并发搜索 ",S,"/",v," 个片源…"]}),e.jsx("div",{className:"progress-line-mini",children:e.jsx("i",{style:{width:`${O}%`}})})]}),e.jsxs("span",{className:"mono-num faint",children:[O,"%"]})]}):M?e.jsxs("div",{className:"search-status",children:[e.jsx(u,{name:"check",size:16}),e.jsxs("span",{children:["搜索完成 · 已检索 ",v," 个片源 · 找到 ",E.length," 部",N?"高清":"",D>0?` · 已跳过 ${D} 个超时源`:""]})]}):null,M?null:e.jsxs(e.Fragment,{children:[y.length>0?e.jsxs("section",{className:"section",style:{marginTop:18},children:[e.jsxs("div",{className:"section-head",children:[e.jsxs("h2",{children:[e.jsx("span",{className:"sec-dot"}),"最近搜索"]}),e.jsx("button",{className:"more",onClick:C,children:"清空"})]}),e.jsx("div",{className:"search-tips",children:y.map(s=>e.jsxs("button",{className:"chip",onClick:()=>{c(s.wd),k(s.wd)},children:[e.jsx(u,{name:"search",size:12}),s.wd]},s.wd))})]}):null,e.jsxs("section",{className:"section",children:[e.jsx("div",{className:"section-head",children:e.jsxs("h2",{children:[e.jsx("span",{className:"sec-dot"}),"大家都在搜"]})}),e.jsx("div",{className:"search-tips",children:je.map(s=>e.jsxs("button",{className:"quick-cat",onClick:()=>{c(s),k(s)},children:[e.jsx(u,{name:"sparkle",size:13}),s]},s))})]}),e.jsx("section",{className:"section",children:e.jsx(be,{className:"!rounded-[24px] p-4",tint:.32,blur:4,children:e.jsxs("div",{className:"row between",children:[e.jsxs("div",{className:"row grow",style:{minWidth:0},children:[e.jsx("span",{className:"source-avatar",children:e.jsx(u,{name:"sparkle",size:17})}),e.jsxs("div",{className:"grow",children:[e.jsx("div",{style:{fontSize:13.5,fontWeight:680},children:"片源智能排序与防超时已开启"}),e.jsx("div",{className:"faint",children:"优先搜索近期响应快、真 1080P/4K 率高的片源"})]})]}),e.jsx("span",{className:"tag tag--good",children:"LIVE"})]})})})]}),E.length>0?e.jsx("div",{className:"grid-3 tap-stagger",style:{marginTop:16},children:E.map(({v:s,hd:i})=>e.jsxs("button",{className:"vod-card",onClick:()=>$(`/detail/${s.siteId}/${s.vodId}`,{state:{preview:s}}),children:[e.jsx(ue,{src:s.pic,name:s.name,remark:s.remarks,score:s.score,badge:i?i.label:"待探测",vodKey:`${s.siteId}:${s.vodId}`}),e.jsx("span",{className:"name",children:s.name}),e.jsxs("span",{className:"meta",children:[s.year?`${s.year} · `:"",s.typeName||s.siteName,s.alts.length>0?` · ${s.alts.length+1} 源`:""]})]},`${s.siteId}:${s.vodId}`))}):M&&!K?e.jsxs("div",{className:"empty",style:{marginTop:16},children:[e.jsx("div",{className:"big",children:"🔍"}),N&&j.length>0?"当前结果没有明确标注 1080P / 2K / 4K 的片源，可关闭高清筛选查看全部（并在详情页实测画质）":`没有找到「${d}」，换个关键词试试`,e.jsx("button",{className:"btn btn-ghost btn-sm",style:{marginTop:6},onClick:()=>{q(!1),c(""),x([])},children:"返回推荐"})]}):null]})}
export{ye as default};
