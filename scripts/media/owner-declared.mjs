import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, lstat, link, open, readFile, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import sharp from 'sharp';
import { hash, project, save, state } from './files.mjs';
import { check, checkMedia, maxBytes } from './pages-check.mjs';

const studio=join(process.env.HOME,'Documentos/TBC_CREATIVE_STUDIO');
const policyPath=join(state,'plug','owner-authorization.json');
const sourcePath=join(studio,'Reports','raw-edit-manifest.json');
const marksPath=join(studio,'Reports','watermarked-manifest-v2.json');
const watermarkProfilePath=join(project,'scripts','plug','watermark-policy.json');
const catalogPath=join(project,'public','media','catalog.json');
const objectDir=join(project,'public','media','objects');
const expectedWatermark='© TBC Our Company';
const hex=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

async function privateJson(path){
  const file=resolve(path),info=await lstat(file);
  check(info.isFile()&&!info.isSymbolicLink()&&info.nlink===1&&info.uid===process.getuid()&&!(info.mode&0o077),'PRIVATE_MANIFEST');
  check(await realpath(file)===file,'PRIVATE_MANIFEST');
  const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
  try{
    const current=await handle.stat();
    check(current.ino===info.ino&&current.dev===info.dev&&current.size===info.size,'PRIVATE_MANIFEST_CHANGED');
    return JSON.parse(await handle.readFile('utf8'));
  }finally{await handle.close();}
}

async function privateFile(path){
  const file=resolve(path),info=await lstat(file);
  check(info.isFile()&&!info.isSymbolicLink()&&info.nlink===1&&info.uid===process.getuid()&&!(info.mode&0o077),'PRIVATE_OUTPUT');
  check(await realpath(file)===file,'PRIVATE_OUTPUT');
  return info;
}

function videoInfo(path){
  const raw=execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',path],
    {encoding:'utf8',timeout:60000,maxBuffer:2*1024*1024});
  const probe=JSON.parse(raw),video=probe.streams.find(stream=>stream.codec_type==='video');
  const audio=probe.streams.find(stream=>stream.codec_type==='audio');
  check(video?.codec_name==='h264'&&video.pix_fmt==='yuv420p'&&video.width>0&&video.height>0,'VIDEO_STREAM');
  check(Number(probe.format.duration)>0&&(!audio||audio.codec_name==='aac'),'VIDEO_AUDIO');
  return {width:video.width,height:video.height,duration:Number(probe.format.duration),audio:!!audio};
}

function makeVideoThumb(path,duration){
  const at=Math.max(0.05,Math.min(1,duration/3));
  return execFileSync('ffmpeg',['-nostdin','-v','error','-threads','1','-filter_threads','1','-ss',String(at),'-i',path,
    '-frames:v','1','-an','-vf',"scale=w='min(iw,480)':h='min(ih,480)':force_original_aspect_ratio=decrease",
    '-c:v','libwebp','-quality','82','-compression_level','4','-threads','1','-f','webp','pipe:1'],
    {encoding:'buffer',timeout:180000,maxBuffer:8*1024*1024});
}

export function appendCatalog(previous,candidates){
  check(previous?.version===1&&Array.isArray(previous.items),'CATALOG_SCHEMA');
  const existingSources=new Set(previous.items.map(item=>item.id));
  const existingOutputs=new Set(previous.items.flatMap(item=>[item.src.slice(8,72),item.thumb.slice(8,72)]));
  const sourceIds=new Set(),outputIds=new Set(),counts=new Map();
  for(const item of previous.items){const key=`${item.type}:${item.orientation}`;counts.set(key,(counts.get(key)??0)+1);}
  const added=candidates.map(candidate=>{
    const {sha,type,orientation,width,height,duration,src,thumb}=candidate;
    check(hex(sha)&&!sourceIds.has(sha)&&!existingSources.has(sha),'SOURCE_DUPLICATE');
    check(['photo','video'].includes(type)&&['vertical','horizontal','square'].includes(orientation),'MEDIA_TYPE');
    check(Number.isSafeInteger(width)&&width>0&&Number.isSafeInteger(height)&&height>0,'MEDIA_DIMENSIONS');
    const srcHash=src.slice(8,72),thumbHash=thumb.slice(8,72);
    check(src.startsWith('objects/')&&thumb.startsWith('objects/')&&hex(srcHash)&&hex(thumbHash), 'OBJECT_KEY');
    check(!outputIds.has(srcHash)&&!outputIds.has(thumbHash)&&!existingOutputs.has(srcHash)&&!existingOutputs.has(thumbHash),
      'DERIVATIVE_DUPLICATE');
    sourceIds.add(sha);outputIds.add(srcHash);outputIds.add(thumbHash);
    const key=`${type}:${orientation}`,index=(counts.get(key)??0)+1;counts.set(key,index);
    const title=`${type==='photo'?'Fotografía':'Vídeo'} ${orientation} ${String(index).padStart(2,'0')}`;
    const item={id:srcHash,title,type,orientation,width,height,src,thumb};
    if(type==='video')check(Number.isFinite(duration)&&duration>0,'VIDEO_DURATION');
    return item;
  });
  return {version:1,items:[...previous.items,...added]};
}

async function prepare(){
  const policy=await privateJson(policyPath),sourceConfig=await privateJson(join(state,'plug','config.json'));
  check(policy.sourceRoot===sourceConfig.source&&policy.declarantUid===process.getuid()&&
    policy.scope==='web-publication-of-owner-declared-material'&&policy.permanentForFutureOwnerAddedFiles===true&&
    policy.commercialLicensing===false&&policy.externalEvidence===null&&
    hex(policy.declarationId)&&createHash('sha256').update(policy.statement).digest('hex')===policy.declarationId,
    'OWNER_DECLARATION');
  const watermarkProfile=JSON.parse(await readFile(watermarkProfilePath,'utf8'));
  check(watermarkProfile.schema===1&&watermarkProfile.profileId==='tbc-watermark-v2'&&
    watermarkProfile.text===expectedWatermark&&watermarkProfile.enabled===true&&
    watermarkProfile.font?.licenseStatus==='verified','WATERMARK_PROFILE_DISABLED');
  const retired=new Set(Array.isArray(policy.retiredSourceSha256s)?policy.retiredSourceSha256s:[]);
  const declared=new Set(policy.sourceSha256s.filter(sha=>!retired.has(sha))),raw=await privateJson(sourcePath),marks=await privateJson(marksPath);
  check(raw.schema===1&&marks.schema===2&&marks.profileId===watermarkProfile.profileId&&
    marks.text===expectedWatermark&&raw.profile==='Natural Professional','CREATIVE_MANIFEST');
  const database=new DatabaseSync(join(state,'plug','catalog.db'),{readOnly:true,timeout:5000});
  try{
    check(database.prepare('PRAGMA integrity_check').get().integrity_check==='ok','SQLITE_INTEGRITY');
    const current=new Map(database.prepare(`SELECT f.sha,f.rights,f.editorial,f.visibility,f.duplicate,j.status,j.profile
      FROM files f JOIN jobs j USING(sha) WHERE f.present=1 AND j.profile=720`).all().map(row=>[row.sha,row]));
    const candidates=[];
    for(const [sha,item] of Object.entries(raw.items)){
      const state=current.get(sha),video=!!item.videoCodec,variant=video?'scinetone':'sony-ST';
      if(!state||retired.has(sha)||!declared.has(sha)||state.rights!=='approved'||state.editorial!=='approved'||
        state.visibility!=='private'||state.duplicate||state.status!=='done')continue;
      const mark=marks.items[`${sha}:${variant}`];
      check(mark&&mark.sha===sha&&mark.variant===variant&&mark.profileId===watermarkProfile.profileId&&
        mark.text===expectedWatermark&&hex(mark.fontSha256)&&
        mark.state==='verified-private-candidate'&&mark.reviewRequired===false&&mark.published===false&&
        hex(mark.outputSha256),'WATERMARK_NOT_APPROVED');
      const path=resolve(mark.outputPath);
      check(path.startsWith(resolve(studio)+'/'),'STUDIO_PATH');
      const stat=await privateFile(path);
      check(stat.size>0&&stat.size<=maxBytes&&await hash(path)===mark.outputSha256,'DERIVATIVE_HASH');
      let width,height,duration=0,thumbBytes;
      if(video){
        const info=videoInfo(path);width=info.width;height=info.height;duration=info.duration;
        check(width<=item.width&&height<=item.height&&Math.max(width,height)<=1280&&
          Math.abs(duration-Number(item.duration))<0.75&&
          info.audio===!String(item.audioAction??'').startsWith('sin audio'),'VIDEO_QC');
        thumbBytes=makeVideoThumb(path,duration);
      }else{
        const image=sharp(path,{failOn:'warning'}),meta=await image.metadata();
        check(meta.format==='webp'&&!meta.exif&&!meta.xmp&&!meta.iptc,'PHOTO_METADATA');
        width=meta.width;height=meta.height;
        check(width<=item.width&&height<=item.height&&Math.max(width,height)<=1920&&
          Math.abs(width/height-item.width/item.height)<0.02,'PHOTO_QC');
        const result=await image.resize({width:480,height:480,fit:'inside',withoutEnlargement:true})
          .webp({quality:82,effort:4}).toBuffer({resolveWithObject:true});
        check(!result.info.exif&&result.info.width<=480&&result.info.height<=480,'THUMBNAIL_QC');
        thumbBytes=result.data;
      }
      check(thumbBytes.length>0&&thumbBytes.length<=maxBytes,'THUMBNAIL_SIZE');
      const src=`objects/${mark.outputSha256}.${video?'mp4':'webp'}`;
      const thumbHash=createHash('sha256').update(thumbBytes).digest('hex');
      candidates.push({sha,type:video?'video':'photo',orientation:height>width?'vertical':'horizontal',
        width,height,duration,src,thumb:`objects/${thumbHash}.webp`,outputPath:path,outputSha256:mark.outputSha256,
        outputBytes:stat.size,thumbBytes,sourceStatus:state.status});
    }
    check(candidates.length>=30&&candidates.filter(item=>item.type==='photo').length>=25&&
      candidates.filter(item=>item.type==='video').length>=5,'EXPECTED_VALID_LOT');
    const sourceHashes=new Set(candidates.map(item=>item.sha));
    check(sourceHashes.size===30,'SOURCE_DUPLICATE');
    return {policy,candidates};
  }finally{database.close();}
}

async function writeObject(key,bytesOrPath){
  check(/^objects\/[a-f0-9]{64}\.(?:webp|mp4)$/.test(key),'OBJECT_KEY');
  const destination=join(objectDir,key.slice(8));
  try{
    const current=await lstat(destination);
    check(current.isFile()&&!current.isSymbolicLink()&&current.nlink===1&&current.size>0&&
      await hash(destination)===key.slice(8,72),'OBJECT_COLLISION');
    return false;
  }catch(error){if(error.code!=='ENOENT')throw error;}
  const temporary=join(objectDir,`.${key.slice(8,24)}.${process.pid}.tmp`);
  try{
    if(typeof bytesOrPath==='string')await copyFile(bytesOrPath,temporary,constants.COPYFILE_EXCL);
    else await writeFile(temporary,bytesOrPath,{flag:'wx',mode:0o644});
    const file=await open(temporary,'r+');try{await file.chmod(0o644);await file.sync();}finally{await file.close();}
    check(await hash(temporary)===key.slice(8,72),'OBJECT_DIGEST');
    try{await link(temporary,destination);}catch(error){if(error.code!=='EEXIST')throw error;check(await hash(destination)===key.slice(8,72),'OBJECT_COLLISION');}
    return true;
  }finally{try{await unlink(temporary);}catch(error){if(error.code!=='ENOENT')throw error;}}
}

export async function publishPrepared({apply=false}={}){
  const {policy,candidates}=await prepare(),mediaDir=join(project,'public','media');
  const previous=await checkMedia(mediaDir);
  const existing=new Map(previous.items.map(item=>[item.id,item]));
  const fresh=[];
  for(const candidate of candidates){
    const prior=existing.get(candidate.src.slice(8,72));
    if(prior)check(prior.src===candidate.src&&prior.thumb===candidate.thumb&&prior.type===candidate.type&&
      prior.orientation===candidate.orientation&&prior.width===candidate.width&&prior.height===candidate.height,
      'PUBLISHED_DERIVATIVE_CHANGED');
    else fresh.push(candidate);
  }
  if(!fresh.length)return {status:'already-present',items:previous.items.length,
    photos:previous.items.filter(i=>i.type==='photo').length,videos:previous.items.filter(i=>i.type==='video').length,additions:0};
  const catalog=appendCatalog(previous,fresh);
  const added=[];
  const priorCatalogSha=await hash(catalogPath);
  if(!apply)return {status:'plan',items:catalog.items.length,photos:catalog.items.filter(i=>i.type==='photo').length,
    videos:catalog.items.filter(i=>i.type==='video').length,additions:fresh.length,
    bytes:fresh.reduce((n,x)=>n+x.outputBytes+x.thumbBytes.length,0)};
  const directory=await lstat(objectDir);
  check(directory.isDirectory()&&!directory.isSymbolicLink()&&await realpath(objectDir)===objectDir,'PUBLIC_OBJECT_DIR');
  for(const candidate of fresh){
    if(await writeObject(candidate.src,candidate.outputPath))added.push({key:candidate.src,bytes:candidate.outputBytes});
    if(await writeObject(candidate.thumb,candidate.thumbBytes))added.push({key:candidate.thumb,bytes:candidate.thumbBytes.length});
  }
  const report=join(state,'reports',`owner-publication-${Date.now()}.json`);
  await save(report,{declarationId:policy.declarationId,items:fresh.map(({sha,type,src,thumb,outputSha256})=>
    ({sourceSha256:sha,type,src,thumb,outputSha256})),previousCatalogSha256:priorCatalogSha});
  const backup=join(state,'reports',`catalog-before-owner-publication-${Date.now()}.json`);
  await save(backup,previous);
  const temporary=join(mediaDir,`.catalog.${process.pid}.tmp`);
  let catalogDigest;
  await writeFile(temporary,JSON.stringify(catalog,null,2)+'\n',{flag:'wx',mode:0o644});
  try{
    const file=await open(temporary,'r+');try{await file.chmod(0o644);await file.sync();}finally{await file.close();}
    await rename(temporary,catalogPath);
    const verified=await checkMedia(mediaDir);
    check(verified.items.length===catalog.items.length&&
      verified.items.filter(i=>i.type==='photo').length===catalog.items.filter(i=>i.type==='photo').length&&
      verified.items.filter(i=>i.type==='video').length===catalog.items.filter(i=>i.type==='video').length,
      'PUBLIC_CATALOG_QC');
    const digest=await hash(catalogPath);
    catalogDigest=digest;
    const reportData={declarationId:policy.declarationId,catalogSha256:digest,items:verified.items.length,
      photos:verified.items.filter(i=>i.type==='photo').length,videos:verified.items.filter(i=>i.type==='video').length,
      sourceSha256Count:fresh.length,newObjects:added.length,
      additionalBytes:added.reduce((total,item)=>total+item.bytes,0)};
    await save(report,reportData);
    return {status:'prepared-locally',catalogSha256:digest,items:reportData.items,photos:reportData.photos,
      videos:reportData.videos,newObjects:reportData.newObjects,additionalBytes:reportData.additionalBytes};
  }catch(error){
    try{await unlink(temporary);}catch{}
    try{
      const currentSha=await hash(catalogPath);
      if(catalogDigest&&currentSha===catalogDigest){
        const restore=join(mediaDir,`.catalog-restore.${process.pid}.tmp`);
        await writeFile(restore,JSON.stringify(previous,null,2)+'\n',{flag:'wx',mode:0o644});
        const file=await open(restore,'r+');try{await file.chmod(0o644);await file.sync();}finally{await file.close();}
        await rename(restore,catalogPath);
      }
    }catch{}
    for(const entry of added){
      try{
        const target=join(objectDir,entry.key.slice(8)),info=await lstat(target);
        if(info.isFile()&&!info.isSymbolicLink()&&info.nlink===1&&await hash(target)===entry.key.slice(8,72))await unlink(target);
      }catch{}
    }
    throw error;
  }
}

if(process.argv[1]&&import.meta.url===new URL(`file://${resolve(process.argv[1])}`).href){
  try{const apply=process.argv.includes('--apply');check(process.argv.slice(2).every(arg=>arg==='--apply'),'ARGUMENTS');
    console.log(await publishPrepared({apply}));}
  catch(error){console.error('Owner publication preparation blocked',error.code??error.name);process.exitCode=1;}
}
