const a="cv.altIndex";
const _altMem=new Map();
function c(){try{return JSON.parse(sessionStorage.getItem(a)??"{}")}catch{return{}}}
function i(s){const e=c();for(const t of s){const n=[{siteId:t.siteId,siteName:t.siteName,vodId:t.vodId,remarks:t.remarks},...t.alts];e[`${t.siteId}:${t.vodId}`]=n;for(const r of t.alts)e[`${r.siteId}:${r.vodId}`]=n}const o=Object.keys(e);if(o.length>300)for(const t of o.slice(0,o.length-300))delete e[t];try{sessionStorage.setItem(a,JSON.stringify(e))}catch{}}
function d(s,e){return c()[`${s}:${e}`]??[{siteId:s,siteName:"",vodId:e}]}
function cleanName(raw){
  return String(raw||"")
    .replace(/[\[\(（【][^\]\)）】]*(?:HD|TC|TS|BD|DVD|4K|1080P|720P|国语|粤语|中字|双语|原声|全集|完结|更新|修复|未删减|电影解说|解说)[^\]\)）】]*[\]\)）】]/gi,"")
    .replace(/\b(?:HD|TC|TS|4K|1080P|720P|国语|粤语|中字|全集)\b/gi,"")
    .replace(/[\s·:：\-—_~～!！?？,，.。'’"“”《》<>]+/g,"")
    .toLowerCase();
}
function seasonOf(raw){
  const s=String(raw||"");
  const m=/第\s*([0-9一二三四五六七八九十]+)\s*季|S0?(\d{1,2})\b/i.exec(s);
  if(!m)return"";
  const map={一:"1",二:"2",三:"3",四:"4",五:"5",六:"6",七:"7",八:"8",九:"9",十:"10"};
  const v=m[1]||m[2]||"";
  return map[v]||String(Number(v)||v);
}
function isMatch(baseName,candName){
  const b=cleanName(baseName),n=cleanName(candName);
  if(!b||!n)return false;
  if(/解说|预告|花絮|彩蛋|幕后/.test(candName)&&!/解说|预告/.test(baseName))return false;
  const sb=seasonOf(baseName),sn=seasonOf(candName);
  if(sb&&sn&&sb!==sn)return false;
  if(b===n)return true;
  if(b.length>=2&&n.length>=2){
    const short=b.length<=n.length?b:n,long=b.length<=n.length?n:b;
    if(long.startsWith(short)&&long.length-short.length<=4&&!sb&&!sn)return true;
  }
  return false;
}
function saveGroup(list){
  if(!Array.isArray(list)||list.length<2)return;
  const e=c();
  const clean=list.map(x=>({siteId:x.siteId,siteName:x.siteName||x.siteId,vodId:String(x.vodId),remarks:x.remarks||""}));
  for(const x of clean)e[`${x.siteId}:${x.vodId}`]=clean;
  const o=Object.keys(e);
  if(o.length>320)for(const t of o.slice(0,o.length-320))delete e[t];
  try{sessionStorage.setItem(a,JSON.stringify(e))}catch{}
}
async function discoverAlts(current,sites,searchFn,onUpdate){
  if(!current?.name||!Array.isArray(sites)||typeof searchFn!=="function")return d(current?.siteId||"",current?.vodId||"");
  const query=String(current.name).replace(/[\[\(（【][^\]\)）】]*[\]\)）】]/g,"").trim()||String(current.name).trim();
  const key=cleanName(current.name);
  const existing=d(current.siteId,current.vodId).map(x=>x.siteId===current.siteId&&x.vodId===current.vodId?{...x,siteName:x.siteName||current.siteName||x.siteId,remarks:x.remarks||current.remarks||""}:x);
  const bySite=new Map();
  for(const x of existing)if(x?.siteId&&x?.vodId)bySite.set(x.siteId,x);
  if(!bySite.has(current.siteId))bySite.set(current.siteId,{siteId:current.siteId,siteName:current.siteName||current.siteId,vodId:String(current.vodId),remarks:current.remarks||""});
  const cached=_altMem.get(key);
  if(cached&&Date.now()-cached.at<10*60*1000){
    for(const x of cached.list)if(!bySite.has(x.siteId))bySite.set(x.siteId,x);
    const merged=[...bySite.values()];
    saveGroup(merged);
    onUpdate?.(merged);
    if(merged.length>=Math.min(4,sites.filter(s=>s.enabled).length))return merged;
  }
  const targets=sites.filter(s=>s.enabled&&!bySite.has(s.id));
  if(targets.length===0){const out=[...bySite.values()];onUpdate?.(out);return out;}
  await Promise.allSettled(targets.map(async site=>{
    try{
      const rows=await searchFn(site,query,4200);
      const hit=(rows||[]).find(r=>isMatch(current.name,r.name));
      if(hit&&!bySite.has(site.id)){
        bySite.set(site.id,{siteId:site.id,siteName:site.name||site.id,vodId:String(hit.vodId),remarks:hit.remarks||""});
        const merged=[...bySite.values()];
        saveGroup(merged);
        _altMem.set(key,{at:Date.now(),list:merged});
        onUpdate?.(merged);
      }
    }catch{}
  }));
  const finalList=[...bySite.values()];
  saveGroup(finalList);
  _altMem.set(key,{at:Date.now(),list:finalList});
  onUpdate?.(finalList);
  return finalList;
}
export{d as g,i as r,discoverAlts as s};
