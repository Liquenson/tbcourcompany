import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { copyFile, link, lstat, open, realpath, unlink, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { directory, hash, json, save, source, state } from './files.mjs';
import { probe, run, videoInput } from './scan.mjs';
import { pagesLimit } from './derive.mjs';

process.umask(0o077);
const identity = { brand:'TBC Our Company', artist:'Cheo Smoke', instagram:'@cheosmoke' };
const sha256 = value => /^[a-f0-9]{64}$/.test(value ?? '');
const fail = code => { throw Object.assign(Error(code), { code }); };

function uniqueMap(rows, key, label) {
  if (!Array.isArray(rows) || !rows.length) fail('INVALID_'+label);
  const map = new Map();
  for (const row of rows) {
    const id = row?.[key];
    if (!sha256(id) || map.has(id)) fail('DUPLICATE_'+label);
    map.set(id,row);
  }
  return map;
}

/** Join owner declarations, DAM rights, watermark orders and measured outputs per source SHA. */
export function createWatermarkedApproval(prepared, declaration, dam, orders, outputs) {
  if (declaration?.scope !== 'web-only' || declaration.commercialLicensing !==
      'not granted by this website publication declaration' || !Array.isArray(declaration.items))
    fail('INVALID_OWNER_DECLARATION');
  const sources = uniqueMap(declaration.items,'sourceSha256','DECLARATION');
  const preparedById = uniqueMap(prepared?.items,'id','PREPARED');
  const damById = uniqueMap(dam,'sha256','DAM');
  const ordersById = uniqueMap(orders,'sha','WATERMARK_ORDER');
  const outputsById = uniqueMap(outputs,'id','WATERMARK_OUTPUT');
  if ([preparedById,damById,ordersById,outputsById].some(map=>map.size!==sources.size)) fail('BATCH_MISMATCH');
  const groupOrder = (item) => (item.type==='photo'?0:2)+(item.orientation==='vertical'?0:1);
  const rows = [...sources.keys()].map(id=>{
    const owner=sources.get(id), sourceItem=preparedById.get(id), asset=damById.get(id);
    const order=ordersById.get(id), output=outputsById.get(id), rights=asset?.rights;
    if (owner.channel!=='web' || owner.editorial!=='approved' || owner.rights!=='approved-by-owner-declaration' ||
        owner.externalEvidence!==null || owner.commercialLicensing!==false) fail('OWNER_DECLARATION_BLOCKED');
    if (!sourceItem || !asset || asset.blocked!==false || asset.sourceCount!==1 || asset.status!=='approved' ||
        asset.visibility!=='public' || rights?.sha256!==id || !rights.channels?.includes('web') ||
        rights.commercial!==false) fail('DAM_RIGHTS_BLOCKED');
    if (!order || order.privateExport!==true || order.brand!==identity.brand || order.artist!==identity.artist ||
        order.instagram!==identity.instagram) fail('WATERMARK_ORDER_BLOCKED');
    if (!output || output.id!==id || output.type!==sourceItem.type || output.orientation!==sourceItem.orientation ||
        !['photo','video'].includes(output.type) || !['vertical','horizontal'].includes(output.orientation) ||
        !/^objects\/[a-f0-9]{64}\.(?:webp|mp4)$/.test(output.src) ||
        !/^objects\/[a-f0-9]{64}\.webp$/.test(output.thumb) ||
        !output.src.endsWith(output.type==='photo'?'.webp':'.mp4') ||
        !Number.isSafeInteger(output.width) || !Number.isSafeInteger(output.height) ||
        output.width<1 || output.height<1) fail('INVALID_WATERMARK_OUTPUT');
    return output;
  }).sort((a,b)=>groupOrder(a)-groupOrder(b)||a.id.localeCompare(b.id));
  if (new Set(rows.map(r=>r.src)).size!==rows.length)
    fail('DUPLICATE_DERIVATIVE');
  const counters=new Map();
  const items=rows.map(output=>{
    const group=`${output.type}:${output.orientation}`;
    const index=(counters.get(group)??0)+1; counters.set(group,index);
    const label=output.type==='photo'?'Fotografía':'Vídeo';
    const title=`${label} ${output.orientation} ${String(index).padStart(2,'0')}`;
    return { id:output.id, title, src:output.src, thumb:output.thumb };
  });
  return { prepared:{ version:1,items:rows }, approved:items };
}

async function safeFile(path) {
  const info=await lstat(path);
  if (!info.isFile() || info.isSymbolicLink() || info.nlink!==1 || info.mode&0o077 || await realpath(path)!==resolve(path))
    fail('UNSAFE_PRIVATE_FILE');
  return info;
}

async function storeFile(root, file, ext) {
  const digest=await hash(file), key=`objects/${digest}${ext}`;
  const target=join(root,key);
  const work=join(root,'work',randomUUID()+ext);
  try {
    try {
      const current=await safeFile(target);
      if (current.size>pagesLimit || await hash(target)!==digest) fail('DAMAGED_OBJECT');
    } catch (error) {
      if (error.code!=='ENOENT') throw error;
      await copyFile(file,work,constants.COPYFILE_EXCL);
      const fd=await open(work,'r+');
      try { await fd.chmod(0o600); await fd.sync(); } finally { await fd.close(); }
      if (await hash(work)!==digest || (await lstat(work)).size>pagesLimit) fail('OBJECT_COPY_FAILED');
      try { await link(work,target); }
      catch (linkError) {
        if (linkError.code!=='EEXIST') throw linkError;
        const current=await safeFile(target);
        if (current.size>pagesLimit || await hash(target)!==digest) fail('DAMAGED_OBJECT');
      }
    }
  } finally {
    try { await unlink(work); } catch (error) { if (error.code!=='ENOENT') throw error; }
  }
  const info=await safeFile(target);
  return { key,bytes:info.size,digest };
}

async function storeBuffer(root, buffer) {
  const digest=createHash('sha256').update(buffer).digest('hex');
  const key=`objects/${digest}.webp`, target=join(root,key), work=join(root,'work',randomUUID()+'.webp');
  try {
    try {
      const info=await safeFile(target);
      if (info.size>pagesLimit || await hash(target)!==digest) fail('DAMAGED_OBJECT');
    } catch (error) {
      if (error.code!=='ENOENT') throw error;
      await writeFile(work,buffer,{flag:'wx',mode:0o600});
      const fd=await open(work,'r+');
      try { await fd.sync(); } finally { await fd.close(); }
      try { await link(work,target); }
      catch (linkError) {
        if (linkError.code!=='EEXIST') throw linkError;
        const info=await safeFile(target);
        if (info.size>pagesLimit || await hash(target)!==digest) fail('DAMAGED_OBJECT');
      }
    }
  } finally {
    try { await unlink(work); } catch (error) { if (error.code!=='ENOENT') throw error; }
  }
  const info=await safeFile(target);
  return { key,bytes:info.size,digest };
}

async function thumbnail(root, item, marked, videoMeta) {
  if (item.type==='photo') {
    return sharp(marked,{failOn:'error'}).resize({width:480,height:480,fit:'inside',withoutEnlargement:true})
      .webp({quality:82,effort:4}).toBuffer();
  }
  const at=Math.max(0.05,Math.min(1,videoMeta.duration/3));
  const temp=join(root,'work',randomUUID()+'.webp');
  try {
    await run('ffmpeg',['-nostdin','-v','error','-xerror','-threads','1',...videoInput,
      '-ss',String(at),'-i',marked,'-frames:v','1','-an','-vf',
      "scale=w='min(iw,480)':h='min(ih,480)':force_original_aspect_ratio=decrease",
      '-c:v','libwebp','-quality','82','-compression_level','4','-threads','1',temp],{timeout:120000});
    await safeFile(temp);
    return await (await import('node:fs/promises')).readFile(temp);
  } finally {
    try { await unlink(temp); } catch (error) { if (error.code!=='ENOENT') throw error; }
  }
}

/** Privately imports verified Agent 13 exports and records only web-approved derivatives. */
export async function importWatermarked(root=state) {
  if (resolve(root)!==state || await realpath(state)!==state) fail('UNSAFE_STATE');
  await directory(join(root,'objects'));
  await directory(join(root,'work'));
  const plug=join(root,'plug');
  const prepared=await json(join(root,'prepared.json'));
  const declaration=await json(join(root,'rights-owner-declaration-2026-12-31.json'));
  const dam=await json(join(root,'dam-catalog.json'));
  const orders=await json(join(root,'agents','watermark-orders.json'));
  const approvedPath=join(root,'approved.json');
  let priorApproved=null;
  try { priorApproved=await json(approvedPath); } catch (error) { if (error.code!=='ENOENT') throw error; }
  const dbPath=join(plug,'catalog.db');
  await safeFile(dbPath);
  const db=new DatabaseSync(dbPath,{readOnly:true,timeout:3000});
  try {
    if (db.prepare('PRAGMA integrity_check').get().integrity_check!=='ok') fail('SQLITE_INTEGRITY');
    const records=db.prepare(`SELECT f.name,f.sha,f.bytes,f.duplicate,f.rights,f.editorial,
      j.status,j.profile,a.brand,a.artist,a.instagram,w.token
      FROM files f JOIN jobs j USING(sha) JOIN attribution a USING(sha) JOIN watermarks w USING(sha)
      WHERE f.present=1 AND j.profile=720 ORDER BY f.sha`).all();
    if (records.length!==25 || records.some(r=>r.duplicate || r.rights!=='approved' || r.editorial!=='approved' ||
      r.status!=='done' || r.profile!==720 || r.brand!==identity.brand || r.artist!==identity.artist ||
      r.instagram!==identity.instagram || !sha256(r.sha) || !sha256(r.token))) fail('SOURCE_RIGHTS_OR_MARKS_BLOCKED');
    const outputById=new Map(), byteKeys=new Set();
    for (const row of records) {
      const input=prepared.items.find(item=>item.id===row.sha);
      if (!input) fail('MISSING_PREPARED_SOURCE');
      const original=resolve(source,row.name);
      if (!original.startsWith(resolve(source)+sep) || await realpath(original)!==original) fail('UNSAFE_ORIGINAL');
      const sourceStat=await lstat(original);
      if (!sourceStat.isFile() || sourceStat.isSymbolicLink() || sourceStat.nlink!==1 ||
        await realpath(original)!==original) fail('UNSAFE_ORIGINAL');
      if (sourceStat.size!==row.bytes || await hash(original)!==row.sha) fail('ORIGINAL_SHA_MISMATCH');
      const video=/\.(?:mp4|mov|m4v|webm)$/i.test(row.name);
      const suffix=video?'mp4':'webp';
      const marked=join(plug,`${row.sha}.${row.token}.marked.${suffix}`);
      const markedStat=await safeFile(marked);
      if (!markedStat.size || await hash(marked)!==row.token) fail('WATERMARK_SHA_MISMATCH');
      let meta;
      if (video) {
        meta=await probe(marked,'video');
        if (meta.format!=='h264' || Math.max(meta.width,meta.height)>1280 ||
          Math.abs(meta.width/meta.height-input.width/input.height)>0.02) fail('WATERMARK_VIDEO_INVALID');
      } else {
        meta=await sharp(marked,{failOn:'error'}).metadata();
        if (meta.format!=='webp' || !meta.width || !meta.height || Math.max(meta.width,meta.height)>1920 ||
          meta.exif || meta.xmp || meta.iptc || Math.abs(meta.width/meta.height-input.width/input.height)>0.02)
          fail('WATERMARK_PHOTO_INVALID');
      }
      if (meta.width>input.width || meta.height>input.height) fail('WATERMARK_UPSCALED');
      const src=await storeFile(root,marked,video?'.mp4':'.webp');
      const preview=await thumbnail(root,input,marked,meta);
      const thumbMeta=await sharp(preview,{failOn:'error'}).metadata();
      if (thumbMeta.format!=='webp' || !thumbMeta.width || !thumbMeta.height ||
        Math.max(thumbMeta.width,thumbMeta.height)>480 || thumbMeta.exif || thumbMeta.xmp || thumbMeta.iptc ||
        Math.abs(thumbMeta.width/thumbMeta.height-meta.width/meta.height)>0.02) fail('WATERMARK_THUMB_INVALID');
      const thumb=await storeBuffer(root,preview);
      byteKeys.add(src.key); byteKeys.add(thumb.key);
      outputById.set(row.sha,{id:row.sha,type:input.type,orientation:input.orientation,
        src:src.key,thumb:thumb.key,width:meta.width,height:meta.height});
    }
    const plan=createWatermarkedApproval(prepared,declaration,dam,orders,[...outputById.values()]);
    if (priorApproved && JSON.stringify(priorApproved)!==JSON.stringify(plan.approved)) fail('APPROVALS_ALREADY_DIFFER');
    const cacheWrites=[];
    for (const item of plan.prepared.items) {
      const suffix=item.type==='video'?'pages-v1-':'web-v1-';
      const path=join(root,'cache',`${suffix}${item.id}.json`);
      const old=await json(path,null);
      if (!old || JSON.stringify(old)!==JSON.stringify(item)) cacheWrites.push({path,item,old});
    }
    const preparedChanged=JSON.stringify(prepared.items)!==JSON.stringify(plan.prepared.items);
    if (preparedChanged || cacheWrites.length) {
      await save(join(root,'reports',`prepared-before-watermark-${Date.now()}.json`),
        { prepared, caches:cacheWrites.map(({path,old})=>({path,old})) });
      for (const {path,item} of cacheWrites) await save(path,item);
      await save(join(root,'prepared.json'),plan.prepared);
    }
    if (!priorApproved) await save(approvedPath,plan.approved);
    return { items:plan.approved.length,photo:plan.prepared.items.filter(x=>x.type==='photo').length,
      video:plan.prepared.items.filter(x=>x.type==='video').length,objects:byteKeys.size };
  } finally { db.close(); }
}

if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const result=await importWatermarked();
    const sizes=await Promise.all((await json(join(state,'approved.json'))).flatMap(x=>[x.src,x.thumb])
      .map(key=>lstat(join(state,key)).then(s=>s.size)));
    console.log({status:'ok',items:result.items,photos:result.photo,videos:result.video,
      objects:result.objects,bytes:sizes.reduce((a,b)=>a+b,0)});
  } catch (error) {
    console.error('Importación privada interrumpida',error.code??error.name);
    process.exitCode=1;
  }
}
