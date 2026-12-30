import { publicationPlan } from '../dam/catalog.mjs';
export const channels = Object.freeze({instagram:'assisted',facebook:'assisted',youtube:'assisted',tiktok:'assisted',x:'manual',pinterest:'assisted',threads:'assisted'});
export function planSocial(assets, requests, history=[], now=new Date()) {
 if (![assets,requests,history].every(Array.isArray) || !Number.isFinite(now.getTime())) throw Error('Invalid input');
 const key=r=>JSON.stringify([r.sha256,r.channel]);
 const counts=new Map();
 for(const r of requests) counts.set(key(r),(counts.get(key(r))||0)+1);
 return requests.map(r=>{
  const reasons=[];
  const matches=assets.filter(a=>a.sha256===r.sha256);
  if(!Object.hasOwn(channels,r.channel)) reasons.push('unknown-channel');
  if(matches.length!==1 || matches[0].blocked!==false || matches[0].sourceCount!==1) reasons.push('source-blocked');
  else {
   const a=matches[0];
   if(!['photo','video'].includes(a.type)|| (r.channel==='youtube'&&a.type!=='video')) reasons.push('unsupported-media');
   reasons.push(...publicationPlan([a],r.channel,true)[0].reasons);
  }
  if(counts.get(key(r))>1 || history.some(h=>key(h)===key(r))) reasons.push('duplicate');
  if(typeof r.caption!=='string'||!r.caption.trim()) reasons.push('missing-caption');
  if(typeof r.scheduledAt!=='string'||!Number.isFinite(Date.parse(r.scheduledAt))||Date.parse(r.scheduledAt)<now.getTime()) reasons.push('invalid-schedule');
  if(r.approved!==true) reasons.push('missing-approval');
  return {sha256:r.sha256,channel:r.channel,scheduledAt:r.scheduledAt,caption:r.caption,mode:'dry-run',allowed:reasons.length===0,reasons};
 });
}

// Draft text has no influence on eligibility or scheduling.
import { artisticCredit } from '../copyright/credits.mjs';
export function socialDraft(asset,caption=''){
  const {text,profile}=artisticCredit(asset);
  return [caption.trim(),text,profile].filter(Boolean).join('\n');
}
