import { publicationPlan } from './catalog.mjs';
import { join } from 'node:path';
import { json, save } from '../media/files.mjs';

export function reconcile(report, previous = [], decisions = []) {
  if (!Array.isArray(report?.originals) || !Array.isArray(previous)) throw Error('Invalid inventory');
  const counts = new Map();
  const authorized = new Set(decisions.map(d=>d?.id).filter(id=>/^[a-f0-9]{64}$/.test(id??'')));
  for (const f of report.originals) {
    if (!/^[a-f0-9]{64}$/.test(f.id)) throw Error('Invalid source hash');
    counts.set(f.id,(counts.get(f.id)||0)+1);
  }
  const old = new Map();
  for (const a of previous) {
    if (old.has(a.sha256)) throw Error('Duplicate catalog record');
    old.set(a.sha256,a);
  }
  const assets = new Map();
  for (const f of report.originals) {
    if (assets.has(f.id)) continue;
    const prior=old.get(f.id);
    const blocked=counts.get(f.id)>1 || (!!f.skip && !(f.skip==='raw' && authorized.has(f.id))) || !['photo','video'].includes(f.type);
    assets.set(f.id,{id:'TBC-'+f.id,sha256:f.id,type:f.type,orientation:f.orientation??null,width:f.width??null,height:f.height??null,duration:f.duration??null,sourceCount:counts.get(f.id),blocked,status:blocked?'pending-review':prior?.status??'pending-review',visibility:blocked?'private':prior?.visibility??'private',tags:prior?.tags??[],project:prior?.project??null,rights:prior?.rights??null});
  }
  return [...assets.values()];
}
export function requireWebRights(assets, decisions) {
  if (!Array.isArray(assets)||!Array.isArray(decisions)||!decisions.length) throw Error('Missing DAM approvals');
  const selected=decisions.map(d=>{
    const matches=assets.filter(a=>a.sha256===d.id);
    if(matches.length!==1||matches[0].blocked!==false||matches[0].sourceCount!==1) throw Error('DAM source blocked');
    return matches[0];
  });
  if(publicationPlan(selected,'web',false).some(d=>!d.allowed)) throw Error('DAM rights blocked');
}
export async function refreshCatalog(root, report, decisions = []) {
  const path=join(root,'dam-catalog.json');
  const previous=await json(path,[]);
  const assets=reconcile(report,previous,decisions);
  await save(path,assets);
  return assets;
}
