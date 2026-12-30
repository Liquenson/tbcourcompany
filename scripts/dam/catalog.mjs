import { fingerprint, evaluateRights } from '../copyright/rights-gate.mjs';
import { extname } from 'node:path';
const types = {photo:['.arw','.jpg','.jpeg','.png','.webp','.tif','.tiff','.dng','.heic','.raw'],video:['.mp4','.mov','.mkv','.webm'],audio:['.wav','.mp3','.flac','.m4a'],design:['.svg','.psd','.ai']};
export function classify(path) {
  const ext = extname(path).toLowerCase();
  return Object.keys(types).find(type => types[type].includes(ext)) ?? 'unknown';
}
export async function ingest(path) {
  const type = classify(path);
  if (type === 'unknown') throw new Error('Unsupported extension');
  const sha256 = await fingerprint(path);
  return { id: 'TBC-'+sha256, sha256, type, status:'pending-review', visibility:'private', tags:[], project:null, rights:null };
}
export function publicationPlan(assets, channel, commercial=true) {
  if (!Array.isArray(assets)) throw new TypeError('Expected assets');
  const records = assets.map(a=>({...a?.rights,sha256:a?.sha256}));
  const decisions = evaluateRights(records,channel,commercial);
  return assets.map((a,i)=>{
    const reasons = [...decisions[i].reasons];
    if (a?.rights?.sha256 !== a?.sha256) reasons.push('rights-hash-mismatch');
    if (a?.status !== 'approved') reasons.push('editorial-not-approved');
    if (a?.visibility !== 'public') reasons.push('not-public');
    if (!Object.hasOwn(types,a?.type)) reasons.push('unsupported-type');
    return {id:a?.id??null,allowed:reasons.length===0,reasons};
  });
}
