// Fixed local actions. These reports never grant rights, enqueue a post or start a payment.
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { state, project, json, save } from '../media/files.mjs';
import { classify, publicationPlan } from '../dam/catalog.mjs';
import { reconcile } from '../dam/inventory.mjs';
import { artisticCredit } from '../copyright/credits.mjs';
import { channels, planSocial, socialDraft } from '../social/planner.mjs';
import { reviewCatalog } from '../../monetization/readiness.mjs';
import { parseCatalog } from '../../src/lib/catalog.ts';
import { publishPrepared } from '../media/owner-declared.mjs';

const folder=join(state,'agents');
const root='https://tbcourcompany.com/';
const model='qwen2.5-coder:1.5b';
// Studio editorial targets, not platform limits or promises of API support.
const profiles={
  18:['instagram','Carrusel o reel',4,5,'Recorre el archivo de fotografía y vídeo.'],
  19:['facebook','Enlace al archivo',16,9,'Descubre el trabajo del estudio en Gran Canaria.'],
  20:['youtube','Vídeo horizontal',16,9,'Producción audiovisual en Gran Canaria.'],
  21:['tiktok','Vídeo vertical',9,16,'Descubre el archivo de vídeo vertical.'],
  22:['x','Texto con enlace',16,9,'Fotografía y vídeo en Gran Canaria.'],
  23:['pinterest','Pin vertical',2,3,'Explora las fotografías verticales del estudio.'],
  24:['threads','Conversación',1,1,'¿Qué cambia al componer la misma escena en vertical u horizontal?']
};

async function safe(path,dir=false,restricted=false){
  const info=await lstat(path);
  if(await realpath(path)!==path || (dir?!info.isDirectory():!info.isFile()||info.nlink!==1)
    || (restricted && (info.mode&0o077))) throw Error('unsafe-path');
  return path;
}

async function source(file){
  const path=await safe(join(project,file));
  if((await lstat(path)).size>8*1024*1024) throw Error('size');
  return readFile(path,'utf8');
}

async function defaultIdentity(){
  const path=await safe(join(state,'plug','catalog.db'),false,true);
  const db=new DatabaseSync(path,{readOnly:true,timeout:3000});
  try {
    const current=db.prepare("SELECT brand,artist,instagram FROM credits WHERE scope='default'").get();
    artisticCredit(current);
    return current;
  } finally {db.close();}
}

function managed(db){
  return db.prepare('PRAGMA user_version').get().user_version>=4;
}

function restrict(db,assets){
  if(!managed(db)) return assets;
  // Publication requests identify content by SHA, not by its on-disk occurrence.
  const held=new Set(db.prepare("SELECT DISTINCT sha FROM managed WHERE state IS NOT 'active'")
    .all().map(row=>row.sha));
  return assets.map(a=>held.has(a.sha256)?{
    ...a,blocked:true,managementHold:true,visibility:'private',status:'pending-review',rights:null
  }:a);
}

// Use the very same overrides on the legacy dashboard and in scheduled plans.
export async function applyManagement(assets){
  if(!assets.length) return assets;
  const path=await safe(join(state,'plug','catalog.db'),false,true);
  const db=new DatabaseSync(path,{readOnly:true,timeout:3000});
  try {return restrict(db,assets);} finally {db.close();}
}

async function inventory(){
  const path=await safe(join(state,'plug','catalog.db'),false,true);
  const db=new DatabaseSync(path,{readOnly:true,timeout:3000});
  try {
    const rows=db.prepare(`SELECT name,files.sha AS sha,duplicate,visibility,rights,editorial,
        brand,artist,instagram,status,
        json_extract(meta,'$.shape') AS orientation,json_extract(meta,'$.w') AS width,
        json_extract(meta,'$.h') AS height,json_extract(meta,'$.duration') AS duration,
        json_extract(meta,'$.categoryId') AS categoryId,json_extract(meta,'$.categoryPath') AS categoryPath
      FROM files JOIN attribution USING(sha) LEFT JOIN jobs j ON files.sha=j.sha AND j.profile=720
      WHERE present=1 ORDER BY files.sha`).all();
    const previous=await json(join(state,'dam-catalog.json'),[]);
    const assets=reconcile({originals:rows.map(r=>({...r,id:r.sha,type:classify(r.name),
      skip:r.duplicate || r.status!=='done'}))},previous);
    const byId=new Map(rows.map(r=>[r.sha,r]));
    for(const a of assets){
      const r=byId.get(a.sha256);
      // A DAM approval cannot supersede a restriction in the local library.
      if(r.visibility!=='public') a.visibility='private';
      if(r.editorial!=='approved') a.status='pending-review';
      if(r.rights!=='approved') a.rights=null;
      a.categoryId=r.categoryId;
      try{a.categoryPath=JSON.parse(r.categoryPath||'[]');}catch{a.categoryPath=[];}
      a.credit={brand:r.brand,artist:r.artist,instagram:r.instagram};
    }
    return restrict(db,assets);
  } finally {db.close();}
}

function gate(assets,channel){
  return publicationPlan(assets,channel,channel!=='web').map(({reasons},i)=>{
    const a=assets[i];
    if(a.blocked||a.sourceCount!==1) reasons.push('source-blocked');
    if(!a.categoryId) reasons.push('category-unassigned');
    if(a.managementHold) reasons.push('management-hold');
    return {sha256:a.sha256,eligible:!reasons.length,reasons};
  });
}

async function copyright(assets){
  const checks=gate(assets,'web');
  const watermark=JSON.parse(await source('scripts/plug/watermark-policy.json'));
  return {summary:`${checks.length} SHA revisados · ${checks.filter(c=>!c.eligible).length} bloqueados para web`,checks,
    watermark:{profileId:watermark.profileId,text:watermark.text,font:watermark.font,
      enabled:watermark.enabled===true,blockedReason:watermark.blockedReason}};
}

function editorial(assets){
  const sheets=assets.map(a=>({
    sha256:a.sha256,
    title:[a.type==='video'?'Vídeo':'Fotografía',a.orientation].filter(Boolean).join(' '),
    byline:a.credit.artist,credit:artisticCredit(a.credit).text,dimensions:[a.width,a.height],
    pending:['descripción visual','texto alternativo','aprobación editorial',
      ...(a.type==='video'?['subtítulos','derechos de audio']:[])],
    blocked:a.blocked
  }));
  return {summary:`${sheets.length} fichas privadas para revisión humana`,sheets};
}

function licensing(assets){
  const matrix=Object.fromEntries(['web',...Object.keys(channels)].map(c=>[c,gate(assets,c)]));
  const eligible=Object.values(matrix).flat().filter(r=>r.eligible).length;
  return {summary:`${assets.length} SHA × ${Object.keys(matrix).length} canales · ${eligible} usos comerciales elegibles`,matrix};
}

async function planner(assets){
  const watermark=JSON.parse(await source('scripts/plug/watermark-policy.json'));
  const requests=await json(join(state,'social-requests.json'),[]);
  const history=await json(join(state,'social-history.json'),[]);
  const checks=planSocial(assets,requests,history).map(({sha256,channel,allowed,reasons})=>{
    const item=assets.find(a=>a.sha256===sha256);
    if(item&&!compatible(item,channel)) reasons.push('format-review');
    return {sha256,channel:Object.hasOwn(channels,channel)?channel:null,allowed:allowed&&!reasons.length,reasons};
  });
  const schedule=Object.keys(channels).map(channel=>{
    const candidates=gate(assets,channel).filter((row,i)=>row.eligible&&compatible(assets[i],channel));
    return {channel,eligible:candidates.length,manualReview:checks.filter(c=>c.channel===channel&&c.allowed).length};
  });
  return {summary:`${schedule.length} canales · ${checks.length} solicitudes revisadas · ${schedule.reduce((n,c)=>n+c.eligible,0)} opciones elegibles`,schedule,checks,
    watermark:{profileId:watermark.profileId,status:watermark.enabled?'ready':'blocked',text:watermark.text}};
}

async function website(assets){
  const result=await publishPrepared({apply:true});
  const publicItems=parseCatalog(JSON.parse(await source('public/media/catalog.json')),new URL('media/',root));
  const checks=gate(assets,'web');
  return {summary:`Derivados autorizados preparados localmente · ${publicItems.length} entradas · ${result.additions} altas`,
    checks,publication:{status:result.status,items:result.items,photos:result.photos,videos:result.videos,
      additions:result.additions,newObjects:result.newObjects??0,additionalBytes:result.additionalBytes??0},
    blocked:result.status==='prepared-locally'?'Pendiente de CI, Preview y sincronización remota.':undefined};
}

function compatible(asset,channel){
  if(asset.blocked) return false;
  if(['youtube','tiktok'].includes(channel)) return asset.type==='video';
  if(channel==='pinterest') return asset.type==='photo';
  return ['photo','video'].includes(asset.type);
}

async function social(assets,id,identity){
  const watermark=JSON.parse(await source('scripts/plug/watermark-policy.json'));
  const [channel,format,w,h,copy]=profiles[id];
  const checks=gate(assets,channel);
  const analysis=assets.flatMap((a,i)=>{
    if(!compatible(a,channel) || !(a.width>0&&a.height>0)) return [];
    const ratio=channel==='instagram'&&a.type==='video'?9/16:w/h;
    const retained=Math.min(a.width/a.height/ratio,ratio*a.height/a.width);
    return [{sha256:a.sha256,eligible:checks[i].eligible,review:checks[i].reasons,
      retainedPercent:Math.round(retained*100),target:ratio,needsCropReview:retained<0.99}];
  });
  const eligible=analysis.filter(row=>row.eligible);
  const text=socialDraft(identity,copy);
  const draft={channel,format,text,url:root+'proyectos',approval:'pending',assets:eligible.map(r=>r.sha256)};
  draft.watermark={profileId:watermark.profileId,text:watermark.text,status:watermark.enabled?'ready':'blocked'};
  if(channel==='youtube') draft.title=identity.brand+' · Vídeo en Gran Canaria';
  if(channel==='pinterest') draft.destination=root+'proyectos#fotografia-vertical';
  if(channel==='x') draft.characters=Array.from(text).length;
  if(channel==='threads') draft.question=copy;
  return {summary:`${format} · ${analysis.length} formatos analizados · ${eligible.length} elegibles`,
    blocked:'Envío deshabilitado. Sin autorización de publicación ni conector autenticado.',draft,analysis};
}

async function marketing(identity){
  // Read only the public studio description. No paths, prompts from media or private captions.
  const page=await source('src/pages/index.astro');
  const description=page.match(/const description = '([^']{1,300})';/)?.[1];
  if(!description) throw Error('public-description');
  let headline=description;
  let generated=false;
  try {
    const response=await fetch('http://127.0.0.1:11434/api/generate',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({model,stream:false,keep_alive:0,
        prompt:'Escribe solo un titular publicitario en español de hasta doce palabras. Sin etiquetas, enlaces ni promesas. Datos públicos: '+description,
        options:{temperature:0,num_predict:48,num_ctx:512,num_thread:2}})
    });
    if(!response.ok) throw Error('local-model');
    const data=await response.json();
    const candidate=data.response?.trim();
    if(data.done===true && typeof candidate==='string' && /^[\p{L}\p{M}0-9 ,.!¿?¡:—"«»'-]{8,150}$/u.test(candidate)){
      generated=true;
      headline=candidate;
    }
  } catch { /* The public description is the offline fallback. */ }
  return {summary:generated?'Propuesta privada generada con Ollama local':'Propuesta con descripción pública. Ollama sin salida utilizable',
    model:generated?model:null,headline,draft:socialDraft(identity,headline),destination:root+'proyectos',
    objective:'Visitas al archivo creativo',approval:'pending',media:[]};
}

async function seo(){
  const sitemap=await source('public/sitemap.xml');
  const robots=await source('public/robots.txt');
  const pages=[];
  for(const name of ['index','proyectos']){
    const page=await source('src/pages/'+name+'.astro');
    const expected=root+(name==='index'?'':name);
    pages.push({name,language:page.includes('<html lang="es">'),
      title:/const title = '[^']+';/.test(page)&&page.includes('<title>{title}</title>'),
      description:/const description = '[^']+';/.test(page)&&page.includes('name="description" content={description}'),
      canonical:page.includes('rel="canonical" href="'+expected+'"'),
      openGraph:page.includes('property="og:title"'),sitemap:sitemap.includes('<loc>'+expected+'</loc>')});
  }
  const directives=['sitemap.xml','proyectos.xml'].map(s=>robots.includes('Sitemap: '+root+s));
  const findings=[...directives,...pages.flatMap(Object.values)].filter(test=>test===false).length;
  return {summary:`2 fuentes Astro y mapas del sitio · ${findings} incidencias`,pages,directives,findings};
}

async function analytics(){
  const db=new DatabaseSync(await safe(join(state,'plug','catalog.db'),false,true),{readOnly:true,timeout:3000});
  try {
    const metrics=db.prepare(`SELECT count(*) scans,sum(json_extract(detail,'$.jobs')) jobs,
      sum(json_extract(detail,'$.errors')) errors,round(avg(json_extract(detail,'$.seconds')),2) meanSeconds
      FROM audit WHERE event='scan' AND at>=unixepoch()-86400 AND at<=unixepoch() AND json_valid(detail)`).get();
    const counts=db.prepare(`SELECT count(*) jobs, count(*) FILTER (WHERE event='error') errors
      FROM audit WHERE event IN ('done','error') AND at BETWEEN unixepoch()-86400 AND unixepoch()`).get();
    Object.assign(metrics,counts);
    const library=db.prepare('SELECT count(*) files,coalesce(sum(bytes),0) bytes FROM files WHERE present').get();
    if(managed(db)){
      const byState=db.prepare(`SELECT state,count(*) n FROM managed m WHERE state IN ('archived','trash','deleted')
        OR EXISTS(SELECT 1 FROM files f WHERE f.name=m.name AND f.sha=m.sha AND f.present) GROUP BY state`).all();
      library.byState=Object.fromEntries(byState.map(r=>[r.state,r.n]));
    }
    if(!metrics.scans) return {summary:'Sin eventos en las últimas 24 horas',library,blocked:'Faltan datos reales.'};
    return {summary:`${library.files} archivos · 24 h · ${metrics.scans} escaneos · ${metrics.jobs} trabajos · ${metrics.errors} errores`,
      library,
      metrics,audience:null,source:'audit.scan',windowSeconds:86400};
  } finally {db.close();}
}

async function monetization(assets){
  const offers=reviewCatalog(JSON.parse(await source('monetization/catalog.json')));
  const rights=gate(assets,'commercial');
  const preparation=reviewCatalog(rights.map(r=>({id:r.sha256,rightsVerified:r.eligible})));
  return {summary:`${offers.length} ofertas · ${preparation.length} activos evaluados · cobros deshabilitados`,
    payments:false,offers,preparation};
}

async function execute(id){
  if(id===26) return seo();
  if(id===27) return analytics();
  if(id===25) return marketing(await defaultIdentity());
  const assets=await inventory();
  if(id===12) return copyright(assets);
  if(id===14) return editorial(assets);
  if(id===15) return licensing(assets);
  if(id===16) return planner(assets);
  if(id===17) return website(assets);
  if(profiles[id]) return social(assets,id,await defaultIdentity());
  if(id===28) return monetization(assets);
  throw Error('unknown');
}

export async function runEditorial(id){
  if(!Number.isInteger(id)||!(id===12||id>=14&&id<=28)) throw Error('unknown');
  await safe(state,true,true);
  await safe(folder,true,true);
  const report=await execute(id);
  await save(join(folder,'editorial-'+id+'.json'),{id,at:new Date().toISOString(),...report});
  return {summary:report.summary,blocked:report.blocked};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    if(process.argv.length!==3||!/^\d{2}$/.test(process.argv[2])) throw Error('args');
    console.log(JSON.stringify(await runEditorial(Number(process.argv[2]))));
  } catch {
    console.error('Fallo de validación o ejecución editorial local');
    process.exitCode=1;
  }
}
