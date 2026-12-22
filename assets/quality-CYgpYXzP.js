export function s(a){
const e=(a||"").toLowerCase(),t=[];
if(/dolby\s*vision|\bdovi\b|dvh1|dvhe|杜比视界/.test(e)||/(^|[^a-z0-9])dv([^a-z0-9]|$)/.test(e)&&/hdr|4k|2160|uhd|remux/.test(e))t.push("杜比视界");
if(/hdr10\+|hdr10plus/.test(e))t.push("HDR10+");
else if(/hdr10?|\bhlg\b|bt\.?2020|video-range\s*=\s*(pq|hlg)/i.test(e))t.push("HDR");
if(e.includes("原盘")||/(^|[^a-z0-9])(remux|bdmv|bdrip|bluray|blu-ray)([^a-z0-9]|$)/.test(e)||e.includes("蓝光"))t.push("原盘");
if(/atmos|truehd|dts-?hd|ec-?3|ac-?3|杜比全景声|杜比音效/.test(e))t.push("杜比音效");
if(/hevc|h\.?265|x265|hev1|hvc1/.test(e))t.push("HEVC");
else if(/\bav1\b|av01/.test(e))t.push("AV1");
if(/60\s*fps|60帧|高帧率/.test(e))t.push("60fps");
return t}
export function q(a){
const raw=String(a||""),e=raw.toLowerCase(),sp=s(raw);
let r=null;
const dm=/(\d{3,4})\s*[x×]\s*(\d{3,4})/.exec(e);
if(dm){
  const w=Number(dm[1]),h=Number(dm[2]),hi=Math.max(w,h),lo=Math.min(w,h);
  r=hi>=3600||lo>=2000?{label:"4K",rank:6}:hi>=2400||lo>=1400?{label:"2K",rank:5}:hi>=1800||lo>=1000?{label:"1080P",rank:3}:hi>=1260||lo>=700?{label:"720P",rank:2}:{label:`${lo||hi}P`,rank:1};
}
if(!r){
  const clean=e.replace(/\d{3,4}\s*[x×]\s*\d{3,4}/g," ");
  r=/(^|[^a-z0-9])(4k|2160p?|uhd)([^a-z0-9]|$)/.test(clean)||clean.includes("4k")||clean.includes("2160")?{label:"4K",rank:6}
  :/(^|[^a-z0-9])(2k|1440p?|qhd)([^a-z0-9]|$)/.test(clean)||clean.includes("1440")?{label:"2K",rank:5}
  :clean.includes("原盘")||/(^|[^a-z0-9])(remux|bdmv)([^a-z0-9]|$)/.test(clean)?{label:"原盘",rank:5}
  :clean.includes("蓝光")||/(^|[^a-z0-9])(bluray|blu-ray|bdrip)([^a-z0-9]|$)/.test(clean)?{label:"蓝光",rank:4}
  :/(^|[^a-z0-9])(1080p?|fhd|full\s*hd)([^a-z0-9]|$)/.test(clean)||clean.includes("1080")?{label:"1080P",rank:3}
  :/(^|[^a-z0-9])(720p?)([^a-z0-9]|$)/.test(clean)||clean.includes("720")?{label:"720P",rank:2}
  :/(^|[^a-z0-9])(540p?)([^a-z0-9]|$)/.test(clean)?{label:"540P",rank:1}
  :clean.includes("高清")||clean.includes("超清")||/(^|[^a-z0-9])hd([^a-z0-9]|$)/.test(clean)?{label:"高清",rank:2}
  :clean.includes("标清")||clean.includes("480")?{label:"标清",rank:1}
  :null;
}
if(r){r.specs=sp;return r}
return sp.length?{label:sp[0],rank:sp[0]==="杜比视界"||sp[0]==="HDR10+"||sp[0]==="HDR"||sp[0]==="原盘"?5:3,specs:sp}:null}
